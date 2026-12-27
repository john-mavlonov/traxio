package engine

import (
	"compress/gzip"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/oschwald/maxminddb-golang"
)

const UnknownValue = "__unknown__"

type DetectedContext struct {
	IP             string
	Country        string
	Region         string
	City           string
	ISP            string
	MobileOperator string
	ConnectionType string
	DeviceType      string
	DeviceModel     string
	OS              string
	OSVersion       string
	Browser         string
	BrowserVersion  string
	Language        string
	AcceptLanguage  string
	GeoLangMismatch bool
	Headers         http.Header
	UserAgent       string
	XRequestedWith string
	Referer        string
	Site           string
	IsBot          bool
	IsProxy        bool
	IsSpyTool      bool
	IsEmptyReferer bool
	RiskScore      int
	BotReason      string
}

type Detector struct {
	mu         sync.RWMutex
	cityDB     *maxminddb.Reader
	dbipDB     *maxminddb.Reader
	asnDB      *maxminddb.Reader
	dcNetworks []*net.IPNet
	BotDB      *DynamicBotDB
	GeoIndex   *GeoIndex
	DeviceDB   *DeviceModelDB
}

type geoCityRecord struct {
	Country struct {
		ISOCode string `maxminddb:"iso_code"`
	} `maxminddb:"country"`
	Subdivisions []struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"subdivisions"`
	City struct {
		Names map[string]string `maxminddb:"names"`
	} `maxminddb:"city"`
}

type geoASNRecord struct {
	AutonomousSystemNumber       uint   `maxminddb:"autonomous_system_number"`
	AutonomousSystemOrganization string `maxminddb:"autonomous_system_organization"`
}

// Known datacenter / moderator / crawler CIDR prefixes for out-of-the-box cloaking
var builtinDatacenterCIDRs = []string{
	// Meta / Facebook crawlers
	"31.13.24.0/21", "31.13.64.0/18", "66.220.144.0/20", "69.63.176.0/20",
	"69.171.224.0/19", "173.252.64.0/18",
	// Google crawlers & Cloud
	"66.249.64.0/19", "34.64.0.0/10", "35.184.0.0/13",
	// AWS common ranges
	"3.0.0.0/9", "18.128.0.0/9", "52.0.0.0/10", "54.64.0.0/11",
	// DigitalOcean / Hetzner / OVH common ranges
	"134.122.0.0/16", "159.65.0.0/16", "167.99.0.0/16", "95.216.0.0/15", "116.202.0.0/15",
}

var botUASignatures = []string{
	"bot", "crawl", "spider", "slurp", "mediapartners", "preview",
	"facebookexternalhit", "facebot", "meta-externalagent", "meta-externalfetcher",
	"adsbot-google", "googlebot", "google-inspectiontool", "bingbot", "bingpreview",
	"yandex", "baiduspider", "duckduckbot", "applebot", "linkedinbot", "twitterbot",
	"whatsapp", "telegrambot", "discordbot", "slackbot", "snapchatads", "snap url preview", "pinterest",
	"bytespider", "headlesschrome", "phantomjs", "selenium", "webdriver",
	"playwright", "puppeteer", "curl/", "wget/", "python-requests", "python-urllib",
	"aiohttp", "go-http-client", "okhttp", "axios/", "node-fetch", "undici",
	"java/", "apache-httpclient", "libwww", "scrapy", "postman", "insomnia", "httpie",
	"ahrefs", "semrush", "mj12bot", "dotbot", "petalbot", "lighthouse", "gtmetrix",
	"checkhost", "check-host", "uptimerobot", "pingdom", "statuscake", "site24x7",
	"hetrixtools", "zabbix", "nagios", "datadog", "freshping", "hosttracker",
	"betteruptime", "newrelic", "monitor", "scanner", "nikto", "nmap", "masscan",
	"sqlmap", "nuclei", "zgrab", "censys", "shodan", "netcraft", "virustotal",
	"urlscan", "phishtank", "safebrowsing",
}

var datacenterISPKeywords = []string{
	// Cloud & Hosting
	"amazon", "aws", "google llc", "google cloud", "microsoft", "azure",
	"hetzner", "digitalocean", "ovh", "linode", "akamai", "vultr", "choopa",
	"contabo", "leaseweb", "scaleway", "oracle cloud", "alibaba", "tencent",
	"cloudflare", "fastly", "imperva", "zscaler", "sucuri", "clouvider",
	"m247", "datacamp", "packethub", "quadranet", "psychz", "colocrossing",
	"frantech", "buyvm", "kamatera", "upcloud", "hostinger", "ionos",
	"servers tech", "vdsina", "aeza", "firstbyte", "timeweb", "selectel",
	"pq.hosting", "stark industries", "melbikomas", "serverius", "worldstream",
	"datacenter", "hosting", "vps",
	// Moderators & Ad Platforms
	"meta platforms", "facebook", "bytedance", "tiktok", "snap inc", "pinterest",
	// VPN & Proxy providers
	"tor exit", "mullvad", "nordvpn", "nord security", "expressvpn", "surfshark",
	"proton", "private internet access", "cyberghost", "ipvanish", "windscribe",
	"vyprvpn", "tunnelbear", "torguard", "hide.me", "airvpn", "ivpn", "strongvpn",
	"oxylabs", "bright data", "luminati", "smartproxy", "netnut", "soax", "iproyal",
}

var spyToolSignatures = []string{
	"adheart", "adspy", "pipiads", "poweradspy", "bigspy", "anstrex",
	"spyover", "dropispy", "adplexity", "minea", "socialadscout", "publer",
}

var satelliteISPKeywords = []string{
	"starlink", "spacex", "viasat", "hughesnet", "hughes network",
	"iridium", "inmarsat", "oneweb", "eutelsat", "o3b", "intelsat",
	"ses astra", "telesat", "globalstar", "thuraya",
}

var corporateISPKeywords = []string{
	"university", "college", "institute", "academy", "school district",
	"hospital", "medical center", "government", "ministry", "federal",
	"municipality", "city of ", "state of ", "department of ",
	"banking", "credit union", "financial", "insurance",
	"corporation", "enterprise", "airlines", "railways",
	"университет", "институт", "академия", "министерство", "банк",
}

func NewDetector(cityPath, asnPath string) *Detector {
	d := &Detector{
		BotDB:    NewDynamicBotDB(),
		GeoIndex: NewGeoIndex(),
		DeviceDB: NewDeviceModelDB(filepath.Dir(cityPath)),
	}
	dbipPath := filepath.Join(filepath.Dir(cityPath), "dbip-city-lite.mmdb")
	needCity := false
	needDBIP := false
	needASN := false
	if r, err := maxminddb.Open(cityPath); err == nil {
		d.cityDB = r
		log.Printf("GeoIP City DB loaded: %s", cityPath)
		go d.GeoIndex.BuildFromReader(r)
	} else {
		needCity = true
		log.Printf("GeoIP City DB not found (%s) — auto-downloading in background...", cityPath)
	}
	if r, err := maxminddb.Open(dbipPath); err == nil {
		d.dbipDB = r
		log.Printf("DB-IP City Lite DB loaded: %s", dbipPath)
	} else {
		needDBIP = true
		log.Printf("DB-IP City Lite DB not found (%s) — auto-downloading in background...", dbipPath)
	}
	if r, err := maxminddb.Open(asnPath); err == nil {
		d.asnDB = r
		log.Printf("GeoIP ASN DB loaded: %s", asnPath)
	} else {
		needASN = true
		log.Printf("GeoIP ASN DB not found (%s) — auto-downloading in background...", asnPath)
	}
	if needCity || needDBIP || needASN {
		go d.autoDownloadGeoIP(cityPath, dbipPath, asnPath, needCity, needDBIP, needASN)
	}
	go d.monthlyGeoIPRefreshLoop(cityPath, dbipPath, asnPath)
	for _, cidr := range builtinDatacenterCIDRs {
		if _, ipNet, err := net.ParseCIDR(cidr); err == nil {
			d.dcNetworks = append(d.dcNetworks, ipNet)
		}
	}
	return d
}

func downloadGeoFile(urlStr, destPath string) error {
	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return err
	}
	client := &http.Client{Timeout: 90 * time.Second}
	req, err := http.NewRequest(http.MethodGet, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "TRAXIO-GeoIP/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d for %s", resp.StatusCode, urlStr)
	}
	tmp := destPath + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, resp.Body)
	_ = f.Close()
	if err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, destPath)
}

func downloadGzippedGeoFile(urlStr, destPath string) error {
	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return err
	}
	client := &http.Client{Timeout: 180 * time.Second}
	req, err := http.NewRequest(http.MethodGet, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "TRAXIO-GeoIP/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d for %s", resp.StatusCode, urlStr)
	}
	gz, err := gzip.NewReader(resp.Body)
	if err != nil {
		return err
	}
	defer gz.Close()

	tmp := destPath + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, gz)
	_ = f.Close()
	if err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, destPath)
}

func (d *Detector) autoDownloadGeoIP(cityPath, dbipPath, asnPath string, needCity, needDBIP, needASN bool) {
	if needCity {
		if err := downloadGeoFile("https://github.com/P3TERX/GeoLite.mmdb/raw/download/GeoLite2-City.mmdb", cityPath); err == nil {
			if r, err := maxminddb.Open(cityPath); err == nil {
				d.mu.Lock()
				if d.cityDB != nil {
					_ = d.cityDB.Close()
				}
				d.cityDB = r
				d.mu.Unlock()
				log.Printf("GeoIP City DB auto-downloaded and loaded: %s", cityPath)
				go d.GeoIndex.BuildFromReader(r)
			}
		} else {
			log.Printf("GeoIP City DB auto-download failed: %v", err)
		}
	}
	if needDBIP {
		// DB-IP City Lite monthly free MMDB (CC-BY-4.0): try current month, then previous 2 months
		now := time.Now().UTC()
		var lastErr error
		for _, offset := range []int{0, -1, -2} {
			ym := now.AddDate(0, offset, 0).Format("2006-01")
			dlURL := fmt.Sprintf("https://download.db-ip.com/free/dbip-city-lite-%s.mmdb.gz", ym)
			if err := downloadGzippedGeoFile(dlURL, dbipPath); err == nil {
				if r, err := maxminddb.Open(dbipPath); err == nil {
					d.mu.Lock()
					if d.dbipDB != nil {
						_ = d.dbipDB.Close()
					}
					d.dbipDB = r
					d.mu.Unlock()
					log.Printf("DB-IP City Lite DB (%s) auto-downloaded and loaded: %s", ym, dbipPath)
					lastErr = nil
					break
				} else {
					lastErr = err
				}
			} else {
				lastErr = err
			}
		}
		if lastErr != nil {
			log.Printf("DB-IP City Lite DB auto-download failed: %v", lastErr)
		}
	}
	if needASN {
		if err := downloadGeoFile("https://github.com/P3TERX/GeoLite.mmdb/raw/download/GeoLite2-ASN.mmdb", asnPath); err == nil {
			if r, err := maxminddb.Open(asnPath); err == nil {
				d.mu.Lock()
				if d.asnDB != nil {
					_ = d.asnDB.Close()
				}
				d.asnDB = r
				d.mu.Unlock()
				log.Printf("GeoIP ASN DB auto-downloaded and loaded: %s", asnPath)
			}
		} else {
			log.Printf("GeoIP ASN DB auto-download failed: %v", err)
		}
	}
}

func (d *Detector) monthlyGeoIPRefreshLoop(cityPath, dbipPath, asnPath string) {
	ticker := time.NewTicker(24 * time.Hour)
	defer ticker.Stop()
	const maxAge = 30 * 24 * time.Hour
	isStale := func(path string) bool {
		info, err := os.Stat(path)
		if err != nil {
			return true
		}
		return time.Since(info.ModTime()) > maxAge
	}
	for range ticker.C {
		needCity := isStale(cityPath)
		needDBIP := isStale(dbipPath)
		needASN := isStale(asnPath)
		if needCity || needDBIP || needASN {
			log.Printf("GeoIP monthly auto-refresh triggered (city=%v, dbip=%v, asn=%v)", needCity, needDBIP, needASN)
			d.autoDownloadGeoIP(cityPath, dbipPath, asnPath, needCity, needDBIP, needASN)
		}
	}
}

func (d *Detector) Close() {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.cityDB != nil {
		_ = d.cityDB.Close()
	}
	if d.dbipDB != nil {
		_ = d.dbipDB.Close()
	}
	if d.asnDB != nil {
		_ = d.asnDB.Close()
	}
}

func (d *Detector) Detect(r *http.Request) DetectedContext {
	ipStr := extractClientIP(r)
	ua := r.Header.Get("User-Agent")
	ref := r.Header.Get("Referer")

	ctx := DetectedContext{
		IP:             ipStr,
		Country:        UnknownValue,
		Region:         UnknownValue,
		City:           UnknownValue,
		ISP:            UnknownValue,
		MobileOperator: UnknownValue,
		ConnectionType: UnknownValue,
		DeviceType:     UnknownValue,
		DeviceModel:    UnknownValue,
		OS:             UnknownValue,
		Browser:        UnknownValue,
		Language:       parseLanguage(r.Header.Get("Accept-Language")),
		AcceptLanguage: r.Header.Get("Accept-Language"),
		Headers:        r.Header,
		UserAgent:      ua,
		XRequestedWith: strings.TrimSpace(r.Header.Get("X-Requested-With")),
		Referer:        ref,
		Site:           extractHost(ref),
		IsEmptyReferer: strings.TrimSpace(ref) == "",
	}

	// Cloudflare / Proxy geo headers fallback (useful behind CF or testing)
	if cfCountry := strings.ToUpper(strings.TrimSpace(r.Header.Get("CF-IPCountry"))); len(cfCountry) == 2 && cfCountry != "XX" {
		ctx.Country = cfCountry
	}
	if cfRegion := strings.TrimSpace(r.Header.Get("CF-Region")); cfRegion != "" {
		ctx.Region = cfRegion
	}
	if cfCity := strings.TrimSpace(r.Header.Get("CF-IPCity")); cfCity != "" {
		ctx.City = cfCity
	}
	if testCountry := strings.ToUpper(strings.TrimSpace(r.Header.Get("X-Traxio-Country"))); len(testCountry) == 2 {
		ctx.Country = testCountry
	}

	// Local MMDB lookups (100% in-RAM, zero external HTTP requests)
	if parsedIP := net.ParseIP(ipStr); parsedIP != nil {
		d.mu.RLock()
		cityReader := d.cityDB
		dbipReader := d.dbipDB
		asnReader := d.asnDB
		d.mu.RUnlock()

		// Always store canonical English names in ClickHouse & filter engine so GeoLite2 and DB-IP Lite
		// share one unified standard; UI display is localized to Russian via GeoIndex.
		if cityReader != nil {
			var rec geoCityRecord
			if err := cityReader.Lookup(parsedIP, &rec); err == nil {
				if rec.Country.ISOCode != "" {
					ctx.Country = rec.Country.ISOCode
				}
				if len(rec.Subdivisions) > 0 {
					if en := rec.Subdivisions[0].Names["en"]; en != "" {
						ctx.Region = en
					} else if ru := rec.Subdivisions[0].Names["ru"]; ru != "" {
						ctx.Region = ru
					}
				}
				if en := rec.City.Names["en"]; en != "" {
					ctx.City = en
				} else if ru := rec.City.Names["ru"]; ru != "" {
					ctx.City = ru
				}
			}
		}
		// Local RAM fallback: DB-IP City Lite fills City/Region for datacenters, Turkey, Africa, Middle East, Asia (~0.05ms)
		if dbipReader != nil && (ctx.Country == UnknownValue || ctx.Region == UnknownValue || ctx.City == UnknownValue) {
			var rec geoCityRecord
			if err := dbipReader.Lookup(parsedIP, &rec); err == nil {
				if ctx.Country == UnknownValue && rec.Country.ISOCode != "" {
					ctx.Country = rec.Country.ISOCode
				}
				if ctx.Region == UnknownValue && len(rec.Subdivisions) > 0 {
					if en := rec.Subdivisions[0].Names["en"]; en != "" {
						ctx.Region = en
					} else if ru := rec.Subdivisions[0].Names["ru"]; ru != "" {
						ctx.Region = ru
					}
				}
				if ctx.City == UnknownValue {
					if en := rec.City.Names["en"]; en != "" {
						ctx.City = en
					} else if ru := rec.City.Names["ru"]; ru != "" {
						ctx.City = ru
					}
				}
			}
		}
		if asnReader != nil {
			var asn geoASNRecord
			if err := asnReader.Lookup(parsedIP, &asn); err == nil && asn.AutonomousSystemOrganization != "" {
				ctx.ISP = asn.AutonomousSystemOrganization
				if op := detectMobileOperator(asn.AutonomousSystemOrganization); op != "" {
					ctx.MobileOperator = op
					if ctx.ConnectionType == UnknownValue {
						ctx.ConnectionType = "Мобильный (4G/5G)"
					}
				}
			}
		}

		for _, ipNet := range d.dcNetworks {
			if ipNet.Contains(parsedIP) {
				ctx.IsProxy = true
				ctx.ConnectionType = "Дата-центр"
				if ctx.BotReason == "" {
					ctx.BotReason = "IP из диапазона дата-центра / модерации"
				}
				break
			}
		}
	}

	// Proxy headers check (ignore internal reverse-proxy Via from Caddy/Nginx)
	if via := strings.ToLower(strings.TrimSpace(r.Header.Get("Via"))); via != "" {
		if !strings.Contains(via, "caddy") && !strings.Contains(via, "nginx") && !strings.Contains(via, "cloudflare") {
			ctx.IsProxy = true
			if ctx.BotReason == "" {
				ctx.BotReason = "Обнаружены заголовки прокси (Via: " + r.Header.Get("Via") + ")"
			}
		}
	}
	if r.Header.Get("X-Proxy-Id") != "" || r.Header.Get("Proxy-Connection") != "" {
		ctx.IsProxy = true
		if ctx.BotReason == "" {
			ctx.BotReason = "Обнаружены заголовки прокси"
		}
	}

	// ISP datacenter heuristic
	ispLower := strings.ToLower(ctx.ISP)
	for _, kw := range datacenterISPKeywords {
		if strings.Contains(ispLower, kw) {
			ctx.IsProxy = true
			ctx.ConnectionType = "Дата-центр"
			if strings.Contains(ispLower, "meta") || strings.Contains(ispLower, "facebook") || strings.Contains(ispLower, "google") || strings.Contains(ispLower, "bytedance") {
				ctx.IsBot = true
				ctx.BotReason = "ISP модерации: " + ctx.ISP
			} else if ctx.BotReason == "" {
				ctx.BotReason = "Дата-центр / VPN: " + ctx.ISP
			}
			break
		}
	}

	// Satellite & Corporate ISP classification (when not datacenter/mobile)
	if ctx.ISP != UnknownValue && ctx.ConnectionType == UnknownValue {
		for _, kw := range satelliteISPKeywords {
			if strings.Contains(ispLower, kw) {
				ctx.ConnectionType = "Спутниковый"
				break
			}
		}
	}
	if ctx.ISP != UnknownValue && ctx.ConnectionType == UnknownValue {
		for _, kw := range corporateISPKeywords {
			if strings.Contains(ispLower, kw) {
				ctx.ConnectionType = "Корпоративный"
				break
			}
		}
	}

	// Default connection type for residential / broadband ISP
	if ctx.ISP != UnknownValue && ctx.ConnectionType == UnknownValue {
		ctx.ConnectionType = "Wi-Fi / Кабель"
	}

	// User-Agent parsing & Bot detection
	uaLower := strings.ToLower(ua)
	if strings.TrimSpace(ua) == "" {
		ctx.IsBot = true
		ctx.BotReason = "Пустой User-Agent"
	} else {
		for _, sig := range botUASignatures {
			if strings.Contains(uaLower, sig) {
				ctx.IsBot = true
				ctx.BotReason = "Бот-сигнатура в User-Agent: " + sig
				break
			}
		}
		ctx.OS = detectOS(uaLower)
		if chPlat := normalizePlatformHint(r.Header.Get("Sec-CH-UA-Platform")); chPlat != "" {
			if ctx.OS == UnknownValue {
				ctx.OS = chPlat
			} else if !ctx.IsBot && isHardOSConflict(ctx.OS, chPlat) {
				ctx.IsBot = true
				ctx.BotReason = "Спуфинг ОС (Sec-CH-UA-Platform: " + chPlat + " vs UA: " + ctx.OS + ")"
			}
		}
		ctx.OSVersion = detectOSVersion(r, ua, ctx.OS)
		ctx.Browser = detectBrowser(uaLower, strings.ToLower(r.Header.Get("Sec-CH-UA")), strings.ToLower(ctx.XRequestedWith), strings.ToLower(ref))
		ctx.BrowserVersion = detectBrowserVersion(r, ua, ctx.Browser)
		ctx.DeviceType = detectDeviceType(uaLower, ctx.OS)
		if ff := strings.ToLower(r.Header.Get("Sec-CH-UA-Form-Factors")); ff != "" {
			switch {
			case strings.Contains(ff, "watch"):
				ctx.DeviceType = "Носимые"
			case strings.Contains(ff, "tablet"):
				ctx.DeviceType = "Планшеты"
			case strings.Contains(ff, "mobile"):
				ctx.DeviceType = "Мобильные"
			case strings.Contains(ff, "automotive") || strings.Contains(ff, "xr"):
				// keep UA detection or fallback
			case strings.Contains(ff, "desktop") && (ctx.DeviceType == UnknownValue || ctx.DeviceType == "Десктоп"):
				ctx.DeviceType = "Десктоп"
			}
		}
		if ctx.DeviceType == UnknownValue {
			switch strings.TrimSpace(r.Header.Get("Sec-CH-UA-Mobile")) {
			case "?1":
				ctx.DeviceType = "Мобильные"
			case "?0":
				ctx.DeviceType = "Десктоп"
			}
		}
		ctx.DeviceModel = detectDeviceModelEnhanced(r, ua, uaLower)

		// Header anomaly / fingerprint checks for stealth bots & non-browser checkers
		// Note: do NOT flag Chrome's normal Omnibox Sec-Purpose: prefetch as bot
		if !ctx.IsBot {
			secPurpose := strings.ToLower(r.Header.Get("Sec-Purpose") + " " + r.Header.Get("Purpose"))
			if strings.Contains(uaLower, "http://") || strings.Contains(uaLower, "https://") {
				ctx.IsBot = true
				ctx.BotReason = "URL в User-Agent (бот / сервис проверки)"
			} else if ctx.OS == UnknownValue && ctx.Browser == UnknownValue && ctx.DeviceType == UnknownValue {
				ctx.IsBot = true
				ctx.BotReason = "Небраузерный User-Agent (ОС, браузер и устройство не определены)"
			} else if strings.Contains(secPurpose, "preview") {
				ctx.IsBot = true
				ctx.BotReason = "Превью-бот (Sec-Purpose: preview)"
			} else if strings.Contains(uaLower, "mozilla/5.0") &&
				(strings.Contains(uaLower, "chrome/") || strings.Contains(uaLower, "safari/") || strings.Contains(uaLower, "firefox/")) &&
				strings.TrimSpace(r.Header.Get("Accept-Language")) == "" &&
				strings.TrimSpace(r.Header.Get("Accept")) == "" {
				ctx.IsBot = true
				ctx.BotReason = "Аномалия заголовков: браузерный UA без Accept / Accept-Language"
			} else if strings.TrimSpace(r.Header.Get("Sec-CH-UA-Mobile")) == "?1" && ctx.DeviceType == "Десктоп" {
				ctx.IsBot = true
				ctx.BotReason = "Спуфинг устройства (Sec-CH-UA-Mobile vs Desktop UA)"
			}
		}
	}

	// DynamicBotDB checks (Tor Exit Nodes, Custom Bot IP/UA, External crawler-user-agents)
	if d.BotDB != nil {
		if d.BotDB.IsTorExit(ipStr) {
			ctx.IsProxy = true
			ctx.IsBot = true
			ctx.RiskScore += 60
			ctx.ConnectionType = "Tor Exit Node"
			ctx.BotReason = "IP в актуальной базе Tor Exit Nodes"
		}
		if d.BotDB.MatchCustomIP(ipStr) {
			ctx.IsBot = true
			ctx.RiskScore += 75
			ctx.BotReason = "IP в вашей кастомной базе ботов"
		}
		if !ctx.IsBot {
			if matched, rule := d.BotDB.MatchCustomUA(ua); matched {
				ctx.IsBot = true
				ctx.RiskScore += 75
				ctx.BotReason = "UA в вашей базе ботов: " + rule
			} else if d.BotDB.MatchCrawlerUA(ua) {
				ctx.IsBot = true
				ctx.RiskScore += 60
				ctx.BotReason = "Сигнатура из автобазы crawler-user-agents"
			}
		}
	}

	// Spy Tools detection (UA + Referer)
	refLower := strings.ToLower(ref)
	for _, spy := range spyToolSignatures {
		if strings.Contains(uaLower, spy) || strings.Contains(refLower, spy) {
			ctx.IsSpyTool = true
			ctx.IsBot = true
			ctx.RiskScore += 70
			ctx.BotReason = "Обнаружен Spy-сервис: " + spy
			break
		}
	}

	ctx.GeoLangMismatch = isGeoLanguageMismatch(ctx.Country, ctx.AcceptLanguage)

	// Risk Score calculation
	if ctx.IsBot && ctx.RiskScore < 50 {
		ctx.RiskScore += 55
	}
	if ctx.IsProxy && ctx.RiskScore < 40 {
		ctx.RiskScore += 40
	}
	if ctx.RiskScore > 100 {
		ctx.RiskScore = 100
	}

	return ctx
}

func extractClientIP(r *http.Request) string {
	for _, h := range []string{"CF-Connecting-IP", "X-Real-IP", "X-Forwarded-For"} {
		if v := strings.TrimSpace(r.Header.Get(h)); v != "" {
			parts := strings.Split(v, ",")
			ip := strings.TrimSpace(parts[0])
			if ip != "" {
				return ip
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func extractHost(raw string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	return u.Host
}

func parseLanguage(header string) string {
	if strings.TrimSpace(header) == "" {
		return UnknownValue
	}
	first := strings.Split(header, ",")[0]
	code := strings.Split(strings.TrimSpace(first), ";")[0]
	code = strings.Split(code, "-")[0]
	code = strings.ToLower(strings.TrimSpace(code))
	if len(code) < 2 {
		return UnknownValue
	}
	return code
}

func detectOS(ua string) string {
	switch {
	case strings.Contains(ua, "harmonyos"):
		return "HarmonyOS"
	case strings.Contains(ua, "hyperos"):
		return "HyperOS"
	case strings.Contains(ua, "ipad"):
		return "iPadOS"
	case strings.Contains(ua, "iphone") || strings.Contains(ua, "ipod") || strings.Contains(ua, "cpu os"):
		return "iOS"
	case strings.Contains(ua, "playstation"):
		return "PlayStation OS"
	case strings.Contains(ua, "xbox"):
		return "Xbox OS"
	case strings.Contains(ua, "tizen"):
		return "Tizen"
	case strings.Contains(ua, "web0s") || strings.Contains(ua, "webos"):
		return "WebOS"
	case strings.Contains(ua, "kaios"):
		return "KaiOS"
	case strings.Contains(ua, "silk/") || strings.Contains(ua, "fire os") || strings.Contains(ua, "fireos") ||
		(strings.Contains(ua, "android") && (strings.Contains(ua, "kftt") || strings.Contains(ua, "kfjwi") ||
			strings.Contains(ua, "kfap") || strings.Contains(ua, "kfas") || strings.Contains(ua, "kfma") ||
			strings.Contains(ua, "kfmu") || strings.Contains(ua, "kfon") || strings.Contains(ua, "kftr") ||
			strings.Contains(ua, "aftb") || strings.Contains(ua, "aftm") || strings.Contains(ua, "afts") ||
			strings.Contains(ua, "aftt") || strings.Contains(ua, "aftn") || strings.Contains(ua, "aftmm") || strings.Contains(ua, "aftss"))):
		return "Fire OS"
	case strings.Contains(ua, "android"):
		return "Android"
	case strings.Contains(ua, "windows"):
		return "Windows"
	case strings.Contains(ua, "mac os x") || strings.Contains(ua, "macintosh"):
		return "macOS"
	case strings.Contains(ua, "cros"):
		return "ChromeOS"
	case strings.Contains(ua, "linux"):
		return "Linux"
	default:
		return UnknownValue
	}
}

func detectBrowser(ua, secCHUA, xrw, ref string) string {
	switch {
	case strings.Contains(ua, "fban") || strings.Contains(ua, "fbav") || strings.Contains(ua, "fb_iab"):
		return "Facebook WebView"
	case strings.Contains(ua, "instagram"):
		return "Instagram WebView"
	case strings.Contains(ua, "musical_ly") || strings.Contains(ua, "bytedancewebview") || strings.Contains(ua, "tiktok"):
		return "TikTok WebView"
	case strings.Contains(ua, "telegram-android/") ||
		strings.Contains(xrw, "org.telegram.messenger") ||
		strings.Contains(xrw, "org.thunderdog.challegram") ||
		strings.Contains(xrw, "nekox.messenger") ||
		strings.Contains(xrw, "tw.nekomimi.nekogram") ||
		strings.Contains(xrw, "org.telegram.plus") ||
		strings.Contains(ref, "://t.me/") || strings.Contains(ref, "://web.telegram.org") ||
		strings.Contains(ref, "android-app://org.telegram.") ||
		strings.Contains(ref, "android-app://org.thunderdog.challegram") ||
		strings.Contains(ref, "android-app://tw.nekomimi.nekogram") ||
		strings.Contains(ref, "android-app://nekox.messenger"):
		return "Telegram WebView"
	case strings.Contains(ua, "snapchat/") || strings.Contains(xrw, "com.snapchat.android"):
		return "Snapchat WebView"
	case strings.Contains(ua, "micromessenger") || strings.Contains(xrw, "com.tencent.mm"):
		return "WeChat WebView"
	case strings.Contains(ua, " line/") || strings.HasPrefix(ua, "line/") || strings.Contains(xrw, "jp.naver.line.android"):
		return "Line WebView"
	case strings.Contains(ua, "opera mini"):
		return "Opera Mini"
	case strings.Contains(ua, "ucbrowser") || strings.Contains(ua, "ucweb") || strings.Contains(ua, "uc browser"):
		return "UC Browser"
	case strings.Contains(ua, "miuibrowser"):
		return "Mi Browser"
	case strings.Contains(ua, "huaweibrowser") || strings.Contains(ua, "hbpc/"):
		return "Huawei Browser"
	case strings.Contains(ua, "duckduckgo/") || strings.Contains(ua, " ddg/"):
		return "DuckDuckGo"
	case strings.Contains(ua, "vivaldi/") || strings.Contains(secCHUA, "vivaldi"):
		return "Vivaldi"
	case strings.Contains(ua, "brave/") || strings.Contains(secCHUA, "brave"):
		return "Brave"
	case strings.Contains(ua, "samsungbrowser"):
		return "Samsung Internet"
	case strings.Contains(ua, "edg/") || strings.Contains(ua, "edga") || strings.Contains(ua, "edgios"):
		return "Edge"
	case strings.Contains(ua, "opr/") || strings.Contains(ua, "opera"):
		return "Opera"
	case strings.Contains(ua, "yabrowser"):
		return "Yandex Browser"
	case strings.Contains(ua, "firefox") || strings.Contains(ua, "fxios"):
		return "Firefox"
	case strings.Contains(ua, "chrome") || strings.Contains(ua, "crios"):
		return "Chrome"
	case strings.Contains(ua, "safari"):
		return "Safari"
	default:
		return UnknownValue
	}
}

func detectDeviceType(ua, os string) string {
	switch {
	case strings.Contains(ua, "watchos") || strings.Contains(ua, "apple watch") ||
		strings.Contains(ua, "wear os") || strings.Contains(ua, "android wear") ||
		strings.Contains(ua, "galaxy watch") || strings.Contains(ua, "sm-r8") || strings.Contains(ua, "sm-r9") ||
		(os == "Tizen" && strings.Contains(ua, "watch")):
		return "Носимые"
	case strings.Contains(ua, "smart-tv") || strings.Contains(ua, "smarttv") ||
		strings.Contains(ua, "appletv") || strings.Contains(ua, "crkey") ||
		strings.Contains(ua, "hbbtv") || strings.Contains(ua, "netcast") ||
		strings.Contains(ua, "bravia") || strings.Contains(ua, "viera") ||
		strings.Contains(ua, "roku") || strings.Contains(ua, "android tv") || strings.Contains(ua, "googletv") ||
		strings.Contains(ua, "aftb") || strings.Contains(ua, "aftm") || strings.Contains(ua, "afts") ||
		strings.Contains(ua, "aftt") || strings.Contains(ua, "aftn") || strings.Contains(ua, "aftmm") || strings.Contains(ua, "aftss") ||
		os == "Tizen" || os == "WebOS" || os == "PlayStation OS" || os == "Xbox OS":
		return "Smart TV"
	case os == "iPadOS" || strings.Contains(ua, "ipad") || strings.Contains(ua, "tablet") ||
		(os == "Fire OS" && !strings.Contains(ua, "mobile")) ||
		(strings.Contains(ua, "android") && !strings.Contains(ua, "mobile")):
		return "Планшеты"
	case strings.Contains(ua, "mobile") || strings.Contains(ua, "iphone") || strings.Contains(ua, "ipod") ||
		os == "Android" || os == "iOS" || os == "HarmonyOS" || os == "HyperOS" || os == "KaiOS" || os == "Fire OS":
		return "Мобильные"
	case os == "Windows" || os == "macOS" || os == "Linux" || os == "ChromeOS":
		return "Десктоп"
	default:
		return UnknownValue
	}
}

func detectDeviceModel(rawUA, ua string) string {
	switch {
	case strings.Contains(ua, "iphone"):
		return "iPhone"
	case strings.Contains(ua, "ipad"):
		return "iPad"
	case strings.Contains(ua, "sm-s93"):
		return "Samsung Galaxy S25"
	case strings.Contains(ua, "sm-s92"):
		return "Samsung Galaxy S24"
	case strings.Contains(ua, "sm-s91"):
		return "Samsung Galaxy S23"
	case strings.Contains(ua, "sm-s90"):
		return "Samsung Galaxy S22"
	case strings.Contains(ua, "sm-a55") || strings.Contains(ua, "sm-a54"):
		return "Samsung Galaxy A55"
	case strings.Contains(ua, "sm-f9") || strings.Contains(ua, "sm-f7"):
		return "Samsung Galaxy Z"
	case strings.Contains(ua, "sm-"):
		return "Samsung Galaxy"
	case strings.Contains(ua, "pixel 9"):
		return "Google Pixel 9"
	case strings.Contains(ua, "pixel 8"):
		return "Google Pixel 8"
	case strings.Contains(ua, "pixel 7"):
		return "Google Pixel 7"
	case strings.Contains(ua, "pixel"):
		return "Google Pixel"
	case strings.Contains(ua, "poco"):
		return "POCO"
	case strings.Contains(ua, "xiaomi") || strings.Contains(ua, "redmi"):
		return "Xiaomi / Redmi"
	case strings.Contains(ua, "oneplus"):
		return "OnePlus"
	case strings.Contains(ua, "huawei"):
		return "Huawei"
	case strings.Contains(ua, "honor"):
		return "Honor"
	case strings.Contains(ua, "oppo") || strings.Contains(ua, "cph"):
		return "OPPO"
	case strings.Contains(ua, "vivo"):
		return "Vivo"
	case strings.Contains(ua, "realme") || strings.Contains(ua, "rmx"):
		return "Realme"
	case strings.Contains(ua, "motorola") || strings.Contains(ua, "moto "):
		return "Motorola"
	case strings.Contains(rawUA, "Macintosh"):
		return "Mac"
	case strings.Contains(ua, "cros"):
		return "Chromebook"
	case strings.Contains(ua, "windows nt"):
		return "Windows PC"
	case strings.Contains(ua, "android"):
		return "Android Smartphone"
	case strings.Contains(ua, "linux"):
		return "Linux PC"
	default:
		return UnknownValue
	}
}

type carrierRule struct {
	name     string
	keywords []string
}

var mobileCarrierRules = []carrierRule{
	// CIS (RU / UA / KZ / BY / UZ)
	{"Beeline", []string{"vimpelcom", "pvimpelcom", "beeline", "ka-tel", "kar-tel", "unitel llc"}},
	{"MTS", []string{"mts pjsc", "mobile telesystems", "mgts", "jllc mobile telesystems"}},
	{"MegaFon", []string{"megafon", "pjsc megafon", "netbynet"}},
	{"Tele2 / T2", []string{"t2 mobile", "tele2", "t2 rtk", "rostelecom mobile", "mobile telecom-service"}},
	{"Yota", []string{"yota", "scartel"}},
	{"Kyivstar", []string{"kyivstar"}},
	{"Vodafone", []string{"vodafone", "vf ukraine", "mts ukraine"}},
	{"Lifecell", []string{"lifecell", "astelit"}},
	{"Kcell / Activ", []string{"kcell", "activ"}},
	{"A1", []string{"a1 belarus", "velcom", "a1 telekom"}},
	{"Ucell / Uzmobile", []string{"ucell", "coscom", "uzmobile", "uzbektelecom"}},
	// US / CA
	{"T-Mobile", []string{"t-mobile", "tmobile", "sprint"}},
	{"AT&T", []string{"at&t mobility", "att mobility", "cingular"}},
	{"Verizon", []string{"verizon wireless", "cellco partnership"}},
	{"Rogers", []string{"rogers wireless", "rogers communications"}},
	{"Bell", []string{"bell mobility"}},
	{"Telus", []string{"telus mobility"}},
	// Europe
	{"Orange", []string{"orange s.a", "orange polska", "orange espagne", "orange romania", "orange mobile"}},
	{"O2 / Telefonica", []string{"telefonica", "o2 uk", "o2 deutschland", "o2 czech", "movistar"}},
	{"Deutsche Telekom", []string{"deutsche telekom", "telekom deutschland"}},
	{"Three", []string{"hutchison 3g", "three uk", "hi3g"}},
	{"EE", []string{"ee limited", "everything everywhere"}},
	{"TIM", []string{"telecom italia mobile", "tim s.p.a"}},
	{"WindTre", []string{"wind tre", "windtre"}},
	{"Iliad / Free Mobile", []string{"free mobile", "iliad italia"}},
	{"SFR", []string{"societe francaise du radiotelephone", "sfr"}},
	{"Bouygues", []string{"bouygues telecom"}},
	{"Play", []string{"p4 sp", "play mobile"}},
	{"Plus", []string{"polkomtel"}},
	{"Swisscom", []string{"swisscom"}},
	{"Telia", []string{"telia"}},
	{"Elisa", []string{"elisa oyj"}},
	{"Turkcell", []string{"turkcell"}},
	{"Turk Telekom", []string{"avea", "turk telekom"}},
	// LATAM & Asia
	{"Claro", []string{"claro", "america movil", "telcel"}},
	{"Vivo", []string{"telefonica brasil", "vivo"}},
	{"Jio", []string{"reliance jio"}},
	{"Airtel", []string{"bharti airtel"}},
	{"NTT Docomo", []string{"ntt docomo"}},
	{"SoftBank", []string{"softbank"}},
	{"KT / SK Telecom", []string{"sk telecom", "kt corporation", "lg uplus"}},
}

func detectMobileOperator(isp string) string {
	low := strings.ToLower(strings.TrimSpace(isp))
	if low == "" {
		return ""
	}
	for _, rule := range mobileCarrierRules {
		for _, kw := range rule.keywords {
			if strings.Contains(low, kw) {
				return rule.name
			}
		}
	}
	return ""
}
