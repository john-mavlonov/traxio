package engine

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"log"
	"net"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

type customUARule struct {
	raw   string
	lower string
	re    *regexp.Regexp
}

// DynamicBotDB stores auto-updated Tor exit nodes, external crawler-user-agents regexes,
// and user-defined custom UA / IP / CIDR bot rules in RAM.
type DynamicBotDB struct {
	mu              sync.RWMutex
	torIPs          map[string]struct{}
	crawlerPatterns []*regexp.Regexp
	customUAs       []customUARule
	customIPs       map[string]struct{}
	customCIDRs     []*net.IPNet
	lastUpdated     time.Time
}

func NewDynamicBotDB() *DynamicBotDB {
	return &DynamicBotDB{
		torIPs:    make(map[string]struct{}),
		customIPs: make(map[string]struct{}),
	}
}

func (b *DynamicBotDB) StartUpdater(ctx context.Context) {
	go func() {
		b.Refresh(ctx)
		ticker := time.NewTicker(24 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				b.Refresh(ctx)
			}
		}
	}()
}

var torListMirrors = []string{
	"https://raw.githubusercontent.com/SecOps-Institute/Tor-IP-Addresses/master/tor-exit-nodes.lst",
	"https://check.torproject.org/torbulkexitlist",
	"https://www.dan.me.uk/torlist/?exit",
}

const crawlerUAMirror = "https://raw.githubusercontent.com/monperrus/crawler-user-agents/master/crawler-user-agents.json"

func (b *DynamicBotDB) Refresh(ctx context.Context) int {
	torLoaded := b.refreshTor(ctx)
	b.refreshCrawlerUAs(ctx)
	return torLoaded
}

func (b *DynamicBotDB) refreshTor(ctx context.Context) int {
	for _, url := range torListMirrors {
		reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
		if err != nil {
			cancel()
			continue
		}
		req.Header.Set("User-Agent", "TRAXIO-BotDB/1.0")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			cancel()
			log.Printf("BotDB Tor mirror failed (%s): %v", url, err)
			continue
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			cancel()
			continue
		}

		next := make(map[string]struct{}, 2048)
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			if net.ParseIP(line) != nil {
				next[line] = struct{}{}
			}
		}
		resp.Body.Close()
		cancel()

		if len(next) > 0 {
			b.mu.Lock()
			b.torIPs = next
			b.lastUpdated = time.Now().UTC()
			b.mu.Unlock()
			log.Printf("DynamicBotDB updated: %d Tor exit nodes loaded from %s", len(next), url)
			return len(next)
		}
	}
	return 0
}

func (b *DynamicBotDB) refreshCrawlerUAs(ctx context.Context) int {
	reqCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, crawlerUAMirror, nil)
	if err != nil {
		return 0
	}
	req.Header.Set("User-Agent", "TRAXIO-BotDB/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Printf("BotDB crawler-user-agents refresh failed: %v", err)
		return 0
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0
	}

	var entries []struct {
		Pattern string `json:"pattern"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&entries); err != nil {
		return 0
	}

	compiled := make([]*regexp.Regexp, 0, len(entries))
	for _, e := range entries {
		p := strings.TrimSpace(e.Pattern)
		if p == "" {
			continue
		}
		if re, err := regexp.Compile("(?i)" + p); err == nil {
			compiled = append(compiled, re)
		}
	}

	if len(compiled) > 0 {
		b.mu.Lock()
		b.crawlerPatterns = compiled
		b.lastUpdated = time.Now().UTC()
		b.mu.Unlock()
		log.Printf("DynamicBotDB updated: %d crawler-user-agents regexes loaded", len(compiled))
	}
	return len(compiled)
}

func (b *DynamicBotDB) SetCustomRules(uasRaw, ipsRaw string) {
	uaRules := []customUARule{}
	for _, line := range strings.Split(uasRaw, "\n") {
		p := strings.TrimSpace(line)
		if p == "" || strings.HasPrefix(p, "#") {
			continue
		}
		rule := customUARule{raw: p, lower: strings.ToLower(p)}
		if strings.HasPrefix(p, "/") && len(p) > 2 {
			var pat string
			if strings.HasSuffix(p, "/i") && len(p) > 3 {
				pat = "(?i)" + p[1:len(p)-2]
			} else if strings.HasSuffix(p, "/") {
				pat = "(?i)" + p[1:len(p)-1]
			}
			if pat != "" {
				if re, err := regexp.Compile(pat); err == nil {
					rule.re = re
				}
			}
		} else if strings.Contains(p, "*") {
			escaped := regexp.QuoteMeta(p)
			regexStr := "(?i)^" + strings.ReplaceAll(escaped, `\*`, ".*") + "$"
			if re, err := regexp.Compile(regexStr); err == nil {
				rule.re = re
			}
		}
		uaRules = append(uaRules, rule)
	}

	ipMap := make(map[string]struct{})
	cidrs := []*net.IPNet{}
	for _, line := range strings.Split(ipsRaw, "\n") {
		t := strings.TrimSpace(line)
		if t == "" || strings.HasPrefix(t, "#") {
			continue
		}
		if strings.Contains(t, "/") {
			if _, ipNet, err := net.ParseCIDR(t); err == nil {
				cidrs = append(cidrs, ipNet)
			}
		} else if parsed := net.ParseIP(t); parsed != nil {
			ipMap[parsed.String()] = struct{}{}
		}
	}

	b.mu.Lock()
	b.customUAs = uaRules
	b.customIPs = ipMap
	b.customCIDRs = cidrs
	b.mu.Unlock()
}

func (b *DynamicBotDB) IsTorExit(ip string) bool {
	b.mu.RLock()
	_, ok := b.torIPs[ip]
	b.mu.RUnlock()
	return ok
}

func (b *DynamicBotDB) MatchCustomIP(ipStr string) bool {
	parsed := net.ParseIP(strings.TrimSpace(ipStr))
	if parsed == nil {
		return false
	}
	norm := parsed.String()
	b.mu.RLock()
	defer b.mu.RUnlock()
	if _, ok := b.customIPs[norm]; ok {
		return true
	}
	for _, n := range b.customCIDRs {
		if n.Contains(parsed) {
			return true
		}
	}
	return false
}

func (b *DynamicBotDB) MatchCustomUA(ua string) (bool, string) {
	if strings.TrimSpace(ua) == "" {
		return false, ""
	}
	uaLower := strings.ToLower(ua)
	b.mu.RLock()
	defer b.mu.RUnlock()
	for _, r := range b.customUAs {
		if r.re != nil {
			if r.re.MatchString(ua) {
				return true, r.raw
			}
		} else if strings.Contains(uaLower, r.lower) {
			return true, r.raw
		}
	}
	return false, ""
}

func (b *DynamicBotDB) MatchCrawlerUA(ua string) bool {
	if strings.TrimSpace(ua) == "" {
		return false
	}
	b.mu.RLock()
	patterns := b.crawlerPatterns
	b.mu.RUnlock()
	for _, re := range patterns {
		if re.MatchString(ua) {
			return true
		}
	}
	return false
}

func (b *DynamicBotDB) Stats() (count int, updatedAt time.Time) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.torIPs), b.lastUpdated
}

func (b *DynamicBotDB) FullStats() (torCount, crawlerCount, customUACount, customIPCount int, updatedAt time.Time) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.torIPs), len(b.crawlerPatterns), len(b.customUAs), len(b.customIPs) + len(b.customCIDRs), b.lastUpdated
}
