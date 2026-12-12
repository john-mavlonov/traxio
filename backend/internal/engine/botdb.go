package engine

import (
	"bufio"
	"context"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// DynamicBotDB stores auto-updated Tor exit nodes and dynamic datacenter IPs in RAM.
type DynamicBotDB struct {
	mu          sync.RWMutex
	torIPs      map[string]struct{}
	lastUpdated time.Time
}

func NewDynamicBotDB() *DynamicBotDB {
	return &DynamicBotDB{
		torIPs: make(map[string]struct{}),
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

func (b *DynamicBotDB) Refresh(ctx context.Context) int {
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

func (b *DynamicBotDB) IsTorExit(ip string) bool {
	b.mu.RLock()
	_, ok := b.torIPs[ip]
	b.mu.RUnlock()
	return ok
}

func (b *DynamicBotDB) Stats() (count int, updatedAt time.Time) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.torIPs), b.lastUpdated
}
