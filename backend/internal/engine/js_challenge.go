package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"log"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"

	"traxio/internal/models"
)

type JSChallengeConfig struct {
	FallbackLandingID string
	FailType          string // "" | "landing" | "offer" | "url"
	FailTarget        string
}

func IsJSChallengeAction(actionType string) bool {
	return actionType == "js_challenge" ||
		strings.HasPrefix(actionType, "js_challenge:") ||
		strings.HasPrefix(actionType, "js_challenge|")
}

func ParseJSChallengeConfig(actionType string) JSChallengeConfig {
	cfg := JSChallengeConfig{}
	if strings.HasPrefix(actionType, "js_challenge|") {
		for _, part := range strings.Split(strings.TrimPrefix(actionType, "js_challenge|"), "|") {
			if strings.HasPrefix(part, "fb=") {
				cfg.FallbackLandingID = strings.TrimSpace(strings.TrimPrefix(part, "fb="))
			} else if strings.HasPrefix(part, "fail=") {
				raw := strings.TrimPrefix(part, "fail=")
				if idx := strings.Index(raw, ":"); idx > 0 {
					cfg.FailType = strings.TrimSpace(raw[:idx])
					target := strings.TrimSpace(raw[idx+1:])
					if cfg.FailType == "url" {
						if unesc, err := url.QueryUnescape(target); err == nil {
							target = unesc
						}
					}
					cfg.FailTarget = target
				}
			}
		}
		return cfg
	}
	if strings.HasPrefix(actionType, "js_challenge:") {
		cfg.FallbackLandingID = strings.TrimSpace(strings.TrimPrefix(actionType, "js_challenge:"))
	}
	return cfg
}

func ExtractJSFallbackLandingID(actionType string) string {
	return ParseJSChallengeConfig(actionType).FallbackLandingID
}

func appendVerdictReason(base, step string) string {
	b := strings.TrimSpace(base)
	s := strings.TrimSpace(step)
	if b == "" {
		return s
	}
	if s == "" {
		return b
	}
	return b + " → " + s
}

type VerifiedJSEntry struct {
	Passed      bool
	RedirectURL string
	FallbackURL string
	FailURL     string
	FailIsFrame bool
	Reason      string
	CreatedAt   time.Time
}

type JSTelemetryPayload struct {
	Token              string   `json:"token"`
	Model              string   `json:"model"`
	Platform           string   `json:"platform"`
	PlatformVersion    string   `json:"platformVersion"`
	Mobile             *bool    `json:"mobile,omitempty"`
	BrowserFullVersion string   `json:"browserFullVersion"`
	Architecture       string   `json:"architecture"`
	FormFactors        []string `json:"formFactors"`
	Brands             []string `json:"brands"`
	GPU                string   `json:"gpu"`
	Screen             string   `json:"screen"`
	ScreenWidth        int      `json:"screenWidth"`
	ScreenHeight       int      `json:"screenHeight"`
	DPR                float64  `json:"dpr"`
	MaxTouchPoints     int      `json:"maxTouchPoints"`
	CPU                int      `json:"cpu"`
	MemoryGB           float64  `json:"memoryGb"`
	Timezone           string   `json:"timezone"`
	Languages          []string `json:"languages"`
	Webdriver          bool     `json:"webdriver"`
	AutomationFlags    []string `json:"automationFlags"`
	Fingerprint        string   `json:"fingerprint"`
	ElapsedMs          int      `json:"elapsedMs"`
	IsBrave            bool     `json:"isBrave"`
	IsTelegram         bool     `json:"isTelegram"`
	IsIOSWebView       bool     `json:"isIOSWebView"`
	DocReferrer        string   `json:"docReferrer"`
	ConnType           string   `json:"connType"`
	ConnEffective      string   `json:"connEffective"`
	ConnRTT            int      `json:"connRtt"`
	ConnDownlink       float64  `json:"connDownlink"`
	OuterZero          bool     `json:"outerZero"`
	PluginsCount       int      `json:"pluginsCount"`
	HasChromeObj       bool     `json:"hasChromeObj"`
}

type JSTelemetrySummary struct {
	Passed             bool     `json:"passed"`
	RiskScore          int      `json:"riskScore"`
	Reasons            []string `json:"reasons,omitempty"`
	GPU                string   `json:"gpu,omitempty"`
	Screen             string   `json:"screen,omitempty"`
	DPR                float64  `json:"dpr,omitempty"`
	MaxTouchPoints     int      `json:"maxTouchPoints"`
	CPU                int      `json:"cpu,omitempty"`
	MemoryGB           float64  `json:"memoryGb,omitempty"`
	Timezone           string   `json:"timezone,omitempty"`
	TZMismatch         bool     `json:"tzMismatch,omitempty"`
	TZMismatchNote     string   `json:"tzMismatchNote,omitempty"`
	ConnType           string   `json:"connType,omitempty"`
	ConnEffective      string   `json:"connEffective,omitempty"`
	ConnRTT            int      `json:"connRtt,omitempty"`
	ConnDownlink       float64  `json:"connDownlink,omitempty"`
	IsIOSWebView       bool     `json:"isIOSWebView,omitempty"`
	Languages          []string `json:"languages,omitempty"`
	Model              string   `json:"model,omitempty"`
	PlatformVersion    string   `json:"platformVersion,omitempty"`
	BrowserFullVersion string   `json:"browserFullVersion,omitempty"`
	Architecture       string   `json:"architecture,omitempty"`
	Webdriver          bool     `json:"webdriver"`
	Fingerprint        string   `json:"fingerprint,omitempty"`
	ElapsedMs          int      `json:"elapsedMs,omitempty"`
}

type PendingJSChallenge struct {
	Click             models.ClickEvent
	RedirectURL       string
	FallbackLandingID string
	FailURL           string
	FailIsFrame       bool
	FailLabel         string
	CreatedAt         time.Time
	Timer             *time.Timer
}

type VerifiedFallbackEntry struct {
	Click       models.ClickEvent
	LandingID   string
	RedirectURL string
	CreatedAt   time.Time
}

type PendingLPTelemetry struct {
	Click     models.ClickEvent
	OfferLink string // populated for js_preland hidden-offer mode
	CreatedAt time.Time
}

// RegisterLPTelemetryToken registers a short-lived one-time token for a local landing/preland visit
// so the auto-injected JS telemetry / hidden-offer verification script can enrich the ClickHouse row
// and (in js_preland mode) release the real offer link only after passing JS anti-bot checks.
func (e *Engine) RegisterLPTelemetryToken(ev models.ClickEvent, offerLink string) string {
	token := uuid.NewString()
	e.lpTelMu.Lock()
	if len(e.lpTel) > 20000 {
		for k, v := range e.lpTel {
			if time.Since(v.CreatedAt) > 10*time.Minute {
				delete(e.lpTel, k)
			}
		}
	}
	e.lpTel[token] = PendingLPTelemetry{Click: ev, OfferLink: offerLink, CreatedAt: time.Now()}
	e.lpTelMu.Unlock()
	return token
}

func normalizePlatformHint(raw string) string {
	p := strings.ToLower(strings.TrimSpace(strings.Trim(raw, `"'`)))
	switch {
	case p == "":
		return ""
	case strings.Contains(p, "android"):
		return "Android"
	case strings.Contains(p, "win"):
		return "Windows"
	case strings.Contains(p, "mac") || p == "darwin":
		return "macOS"
	case p == "ios" || strings.Contains(p, "iphone") || strings.Contains(p, "ipad"):
		return "iOS"
	case strings.Contains(p, "chrome os") || strings.Contains(p, "chromeos") || strings.Contains(p, "chromium os"):
		return "ChromeOS"
	case strings.Contains(p, "linux"):
		return "Linux"
	default:
		return ""
	}
}

func isHardOSConflict(uaOS, hintOS string) bool {
	if uaOS == "" || uaOS == UnknownValue || hintOS == "" || uaOS == hintOS {
		return false
	}
	// Allow Linux <-> Android because Chrome Android "Desktop site" sends Linux UA with Android platform
	if (uaOS == "Linux" && hintOS == "Android") || (uaOS == "Android" && hintOS == "Linux") {
		return false
	}
	// Allow Android-based forks (HyperOS, Fire OS, HarmonyOS) <-> Android
	if (uaOS == "HyperOS" || uaOS == "Fire OS" || uaOS == "HarmonyOS") && (hintOS == "Android" || hintOS == "Linux") {
		return false
	}
	// Allow iOS / iPadOS <-> macOS because iPadOS Safari Desktop mode sends macOS UA
	if (uaOS == "macOS" && (hintOS == "iOS" || hintOS == "iPadOS")) ||
		((uaOS == "iOS" || uaOS == "iPadOS") && (hintOS == "macOS" || hintOS == "iOS" || hintOS == "iPadOS")) {
		return false
	}
	return true
}

func cleanPlatformVersion(pv string) string {
	v := strings.TrimSpace(strings.Trim(pv, `"'`))
	for strings.HasSuffix(v, ".0") {
		v = strings.TrimSuffix(v, ".0")
	}
	return v
}

func evaluateJSTelemetry(ev *models.ClickEvent, payload JSTelemetryPayload) JSTelemetrySummary {
	risk := 0
	reasons := make([]string, 0, 4)

	if jsOS := normalizePlatformHint(payload.Platform); jsOS != "" {
		if ev.OS == "" || ev.OS == UnknownValue {
			ev.OS = jsOS
		} else if isHardOSConflict(ev.OS, jsOS) {
			risk += 65
			reasons = append(reasons, "Спуфинг ОС (JS platform: "+jsOS+" vs UA: "+ev.OS+")")
		}
	}
	if payload.Mobile != nil {
		if ev.DeviceType == "" || ev.DeviceType == UnknownValue {
			if *payload.Mobile {
				ev.DeviceType = "Мобильные"
			} else {
				ev.DeviceType = "Десктоп"
			}
		} else if *payload.Mobile && ev.DeviceType == "Десктоп" {
			risk += 60
			reasons = append(reasons, "Спуфинг устройства (JS mobile=true vs Desktop UA)")
		}
	}

	if m := strings.TrimSpace(payload.Model); m != "" {
		if normalized := mapModelCode(m); normalized != "" && normalized != UnknownValue {
			ev.DeviceModel = normalized
		}
	}
	if pv := cleanPlatformVersion(payload.PlatformVersion); pv != "" {
		switch ev.OS {
		case "Windows":
			parts := strings.Split(pv, ".")
			if len(parts) > 0 {
				major := 0
				_, _ = fmt.Sscanf(parts[0], "%d", &major)
				if major >= 13 {
					ev.OSVersion = "11"
				} else if major >= 1 {
					ev.OSVersion = "10"
				}
			}
		case "Android":
			// Chrome Android UA Reduction freezes UA to "Android 10; K", so always prefer real JS platformVersion
			if ev.OSVersion == "" || ev.OSVersion == "10" {
				ev.OSVersion = pv
			}
		case "macOS":
			// Chrome macOS freezes UA at 10.15.7, so prefer real JS platformVersion
			if ev.OSVersion == "" || ev.OSVersion == "10.15.7" {
				ev.OSVersion = pv
			}
		default:
			if ev.OSVersion == "" {
				ev.OSVersion = pv
			}
		}
	}
	if bv := strings.TrimSpace(payload.BrowserFullVersion); bv != "" {
		ev.BrowserVersion = bv
	}
	// Enrich browser from JS brands, document.referrer, Brave & Telegram signals
	docRefLow := strings.ToLower(strings.TrimSpace(payload.DocReferrer))
	if payload.IsTelegram || strings.Contains(docRefLow, "://t.me/") || strings.Contains(docRefLow, "://web.telegram.org") || strings.Contains(docRefLow, "android-app://org.telegram.") {
		ev.Browser = "Telegram WebView"
	} else if payload.IsBrave && (ev.Browser == "" || ev.Browser == UnknownValue || ev.Browser == "Chrome") {
		ev.Browser = "Brave"
	} else if len(payload.Brands) > 0 && (ev.Browser == "" || ev.Browser == UnknownValue || ev.Browser == "Chrome") {
		for _, b := range payload.Brands {
			bl := strings.ToLower(b)
			switch {
			case strings.Contains(bl, "brave"):
				ev.Browser = "Brave"
			case strings.Contains(bl, "vivaldi"):
				ev.Browser = "Vivaldi"
			case strings.Contains(bl, "opera"):
				ev.Browser = "Opera"
			case strings.Contains(bl, "edge"):
				ev.Browser = "Edge"
			case strings.Contains(bl, "yandex"):
				ev.Browser = "Yandex Browser"
			case strings.Contains(bl, "samsung"):
				ev.Browser = "Samsung Internet"
			}
		}
	}
	// Enrich device type from JS FormFactors
	for _, ff := range payload.FormFactors {
		ffl := strings.ToLower(strings.TrimSpace(ff))
		switch ffl {
		case "watch":
			ev.DeviceType = "Носимые"
		case "tablet":
			ev.DeviceType = "Планшеты"
		case "mobile":
			ev.DeviceType = "Мобильные"
		case "desktop":
			if ev.DeviceType == "" || ev.DeviceType == UnknownValue {
				ev.DeviceType = "Десктоп"
			}
		}
	}
	// Enrich ConnectionType from navigator.connection (Chromium Android reports cellular accurately)
	connLow := strings.ToLower(strings.TrimSpace(payload.ConnType))
	if connLow == "cellular" && ev.ConnectionType != "Дата-центр" && ev.ConnectionType != "Tor Exit Node" {
		ev.ConnectionType = "Мобильный (4G/5G)"
	}
	// Detect modern iPadOS Safari (which disguises itself as macOS Macintosh, but has multi-touch > 1)
	if ev.OS == "macOS" && payload.MaxTouchPoints > 1 {
		ev.OS = "iPadOS"
		ev.DeviceType = "Планшеты"
		ev.DeviceModel = "iPad"
	}

	if payload.Webdriver {
		risk += 80
		reasons = append(reasons, "navigator.webdriver = true (Headless / Automation)")
	}
	if len(payload.AutomationFlags) > 0 {
		risk += 75
		reasons = append(reasons, "Следы автоматизации: "+strings.Join(payload.AutomationFlags, ", "))
	}
	gpuLow := strings.ToLower(strings.TrimSpace(payload.GPU))
	if gpuLow != "" && (strings.Contains(gpuLow, "swiftshader") ||
		strings.Contains(gpuLow, "llvmpipe") ||
		strings.Contains(gpuLow, "software rasterizer") ||
		strings.Contains(gpuLow, "mesa offscreen")) {
		risk += 65
		reasons = append(reasons, "Серверная/виртуальная GPU: "+payload.GPU)
	}
	if ev.DeviceType == "Мобильные" && payload.MaxTouchPoints == 0 {
		risk += 60
		reasons = append(reasons, "Спуфинг мобильного UA (maxTouchPoints = 0)")
	}
	if payload.ScreenWidth <= 0 || payload.ScreenHeight <= 0 {
		risk += 55
		reasons = append(reasons, "Нулевое разрешение экрана (headless)")
	}
	if payload.OuterZero && ev.DeviceType == "Десктоп" {
		risk += 45
		reasons = append(reasons, "Нулевое окно браузера (outerWidth/outerHeight = 0)")
	}
	if ev.DeviceType == "Десктоп" && ev.Browser == "Chrome" {
		if payload.PluginsCount == 0 {
			risk += 25
			reasons = append(reasons, "Chrome Desktop без встроенных плагинов (plugins = 0)")
		}
		if !payload.HasChromeObj {
			risk += 25
			reasons = append(reasons, "Chrome Desktop без объекта window.chrome")
		}
	}

	// Timezone vs IP country check (informational telemetry only — never auto-ban real travelers!)
	tzMismatch, tzNote := checkTimezoneCountryMismatch(ev.Country, payload.Timezone)

	return JSTelemetrySummary{
		Passed:             risk < 60,
		RiskScore:          risk,
		Reasons:            reasons,
		GPU:                strings.TrimSpace(payload.GPU),
		Screen:             strings.TrimSpace(payload.Screen),
		DPR:                payload.DPR,
		MaxTouchPoints:     payload.MaxTouchPoints,
		CPU:                payload.CPU,
		MemoryGB:           payload.MemoryGB,
		Timezone:           strings.TrimSpace(payload.Timezone),
		TZMismatch:         tzMismatch,
		TZMismatchNote:     tzNote,
		ConnType:           strings.TrimSpace(payload.ConnType),
		ConnEffective:      strings.TrimSpace(payload.ConnEffective),
		ConnRTT:            payload.ConnRTT,
		ConnDownlink:       payload.ConnDownlink,
		IsIOSWebView:       payload.IsIOSWebView,
		Languages:          payload.Languages,
		Model:              strings.TrimSpace(payload.Model),
		PlatformVersion:    strings.TrimSpace(payload.PlatformVersion),
		BrowserFullVersion: strings.TrimSpace(payload.BrowserFullVersion),
		Architecture:       strings.TrimSpace(payload.Architecture),
		Webdriver:          payload.Webdriver,
		Fingerprint:        strings.TrimSpace(payload.Fingerprint),
		ElapsedMs:          payload.ElapsedMs,
	}
}

func checkTimezoneCountryMismatch(countryISO, tz string) (bool, string) {
	cc := strings.ToUpper(strings.TrimSpace(countryISO))
	t := strings.TrimSpace(tz)
	if cc == "" || cc == strings.ToUpper(UnknownValue) || t == "" || !strings.Contains(t, "/") {
		return false, ""
	}
	region := strings.SplitN(t, "/", 2)[0]
	expectedRegions := map[string][]string{
		"US": {"America", "Pacific", "US"}, "CA": {"America", "Canada"}, "MX": {"America"}, "BR": {"America"}, "AR": {"America"}, "CO": {"America"}, "CL": {"America"}, "PE": {"America"},
		"GB": {"Europe"}, "DE": {"Europe"}, "FR": {"Europe"}, "IT": {"Europe"}, "ES": {"Europe", "Atlantic"}, "NL": {"Europe"}, "PL": {"Europe"}, "SE": {"Europe"}, "NO": {"Europe"}, "FI": {"Europe"}, "CH": {"Europe"}, "AT": {"Europe"}, "BE": {"Europe"}, "CZ": {"Europe"}, "PT": {"Europe", "Atlantic"}, "IE": {"Europe"}, "UA": {"Europe"}, "BY": {"Europe"}, "RO": {"Europe"}, "GR": {"Europe"}, "HU": {"Europe"},
		"RU": {"Europe", "Asia"}, "TR": {"Europe", "Asia"}, "KZ": {"Asia", "Europe"}, "UZ": {"Asia"}, "TJ": {"Asia"}, "KG": {"Asia"}, "AZ": {"Asia"}, "AM": {"Asia"}, "GE": {"Asia"},
		"CN": {"Asia"}, "JP": {"Asia"}, "KR": {"Asia"}, "IN": {"Asia"}, "ID": {"Asia"}, "VN": {"Asia"}, "TH": {"Asia"}, "SG": {"Asia"}, "MY": {"Asia"}, "PH": {"Asia"}, "AE": {"Asia"}, "SA": {"Asia"}, "IL": {"Asia"},
		"AU": {"Australia", "Pacific"}, "NZ": {"Pacific"},
		"ZA": {"Africa"}, "NG": {"Africa"}, "KE": {"Africa"}, "EG": {"Africa"}, "MA": {"Africa"}, "DZ": {"Africa"}, "TZ": {"Africa"}, "ZM": {"Africa"},
	}
	allowed, ok := expectedRegions[cc]
	if !ok {
		return false, ""
	}
	for _, a := range allowed {
		if strings.EqualFold(region, a) {
			return false, ""
		}
	}
	return true, fmt.Sprintf("IP: %s ≠ часовой пояс браузера: %s", cc, t)
}

// ApplyLPTelemetry enriches a local preland/landing click in ClickHouse with browser JS telemetry
// and returns (passed, offerLink) for js_preland hidden-offer mode.
func (e *Engine) ApplyLPTelemetry(ctx context.Context, payload JSTelemetryPayload) (passed bool, offerLink string) {
	token := strings.TrimSpace(payload.Token)
	if token == "" {
		return false, ""
	}
	e.lpTelMu.Lock()
	pending, ok := e.lpTel[token]
	if ok {
		delete(e.lpTel, token)
	}
	e.lpTelMu.Unlock()
	if !ok {
		return false, ""
	}

	ev := pending.Click
	summary := evaluateJSTelemetry(&ev, payload)
	ev.RawRequest = mergeJSTelemetryIntoRawRequest(ev.RawRequest, summary)
	if !summary.Passed {
		ev.IsBot = 1
		ev.Verdict = "bot"
		ev.VerdictReason = appendVerdictReason(ev.VerdictReason, "JS-антибот (преленд): "+strings.Join(summary.Reasons, "; "))
	} else {
		ev.VerdictReason = appendVerdictReason(ev.VerdictReason, fmt.Sprintf("JS-проверка преленда пройдена (%d мс)", summary.ElapsedMs))
	}

	// Update click row in ClickHouse asynchronously (wait briefly in case batch insert is flushing)
	go func(updated models.ClickEvent) {
		time.Sleep(1500 * time.Millisecond)
		qCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = e.store.CH.Exec(qCtx, `
			ALTER TABLE traxio.clicks
			UPDATE
				os = ?,
				browser = ?,
				device_type = ?,
				device_model = ?,
				connection_type = ?,
				os_version = ?,
				browser_version = ?,
				is_bot = ?,
				verdict = ?,
				verdict_reason = ?,
				raw_request = ?
			WHERE click_id = ?
		`,
			updated.OS,
			updated.Browser,
			updated.DeviceType,
			updated.DeviceModel,
			updated.ConnectionType,
			updated.OSVersion,
			updated.BrowserVersion,
			updated.IsBot,
			updated.Verdict,
			updated.VerdictReason,
			updated.RawRequest,
			updated.ClickID,
		)
	}(ev)

	if !summary.Passed {
		return false, ""
	}
	return true, pending.OfferLink
}

// CreateJSChallenge registers a one-time JS verification challenge for a click.
// Returns (token, noscriptURL) where noscriptURL is non-empty when a fail action (White Page / backup offer / URL) is configured.
// If the client does not execute JS within 12s (e.g. curl/Python/preview crawler),
// the click is recorded once as a bot preserving the original routing reason.
func (e *Engine) CreateJSChallenge(ev models.ClickEvent, redirectURL string, cfg JSChallengeConfig, snap *Snapshot, q url.Values) (string, string) {
	token := uuid.NewString()

	var failURL, failLabel string
	failIsFrame := false
	switch cfg.FailType {
	case "landing":
		if cfg.FailTarget != "" && snap != nil {
			if lp, ok := snap.Landings[cfg.FailTarget]; ok {
				fbToken := uuid.NewString()
				e.verifiedFbMu.Lock()
				if len(e.verifiedFb) > 5000 {
					for k, v := range e.verifiedFb {
						if time.Since(v.CreatedAt) > 2*time.Minute {
							delete(e.verifiedFb, k)
						}
					}
				}
				e.verifiedFb[fbToken] = VerifiedFallbackEntry{
					Click:       ev,
					LandingID:   lp.ID,
					RedirectURL: "",
					CreatedAt:   time.Now(),
				}
				e.verifiedFbMu.Unlock()
				failURL = "/t/js-fallback/" + fbToken
				failIsFrame = true
				failLabel = lp.Name
			}
		}
	case "offer":
		if cfg.FailTarget != "" && snap != nil {
			if of, ok := snap.Offers[cfg.FailTarget]; ok && strings.TrimSpace(of.URL) != "" {
				rawOfferURL := appendOfferParams(of.URL, of.NetworkOfferParams)
				failURL = replaceMacros(rawOfferURL, ev, q)
				failLabel = of.Name
			}
		}
	case "url":
		if rawTarget := strings.TrimSpace(cfg.FailTarget); rawTarget != "" {
			if !strings.HasPrefix(rawTarget, "http://") && !strings.HasPrefix(rawTarget, "https://") && !strings.HasPrefix(rawTarget, "/") {
				rawTarget = "https://" + rawTarget
			}
			failURL = replaceMacros(rawTarget, ev, q)
			failLabel = failURL
		}
	}

	pending := &PendingJSChallenge{
		Click:             ev,
		RedirectURL:       redirectURL,
		FallbackLandingID: strings.TrimSpace(cfg.FallbackLandingID),
		FailURL:           failURL,
		FailIsFrame:       failIsFrame,
		FailLabel:         failLabel,
		CreatedAt:         time.Now(),
	}

	pending.Timer = time.AfterFunc(12*time.Second, func() {
		e.pendingJSMu.Lock()
		p, exists := e.pendingJS[token]
		if exists {
			delete(e.pendingJS, token)
		}
		e.pendingJSMu.Unlock()
		if !exists || p == nil {
			return
		}
		click := p.Click
		click.IsBot = 1
		click.Verdict = "bot"
		click.VerdictReason = appendVerdictReason(click.VerdictReason, "JS-проверка не пройдена (клиент не выполнил JavaScript)")
		if p.FailLabel != "" {
			click.Destination = "JS-блок → " + p.FailLabel
		} else {
			click.Destination = "JS-блок (нет JS)"
		}
		e.emitClick(click)
	})

	e.pendingJSMu.Lock()
	if len(e.pendingJS) > 20000 {
		for k, v := range e.pendingJS {
			if time.Since(v.CreatedAt) > 15*time.Second {
				if v.Timer != nil {
					v.Timer.Stop()
				}
				delete(e.pendingJS, k)
			}
		}
	}
	e.pendingJS[token] = pending
	e.pendingJSMu.Unlock()

	return token, failURL
}

func (e *Engine) emitClick(ev models.ClickEvent) {
	select {
	case e.clickCh <- ev:
	default:
		log.Printf("click buffer full, dropping click %s", ev.ClickID)
	}
	e.publishLog(ev)
}

type JSVerifyResult struct {
	Passed      bool
	RedirectURL string
	FallbackURL string
	FailURL     string
	FailIsFrame bool
	Reason      string
}

// VerifyJSChallenge evaluates browser telemetry, enriches the click event,
// records it once into ClickHouse + Live Logs, and returns redirect/fallback/fail URLs.
func (e *Engine) VerifyJSChallenge(payload JSTelemetryPayload) JSVerifyResult {
	token := strings.TrimSpace(payload.Token)
	if token == "" {
		return JSVerifyResult{Reason: "missing token"}
	}

	e.pendingJSMu.Lock()
	pending, exists := e.pendingJS[token]
	if exists {
		delete(e.pendingJS, token)
	}
	var cached VerifiedJSEntry
	var hasCached bool
	if !exists && e.verifiedJS != nil {
		if ent, ok := e.verifiedJS[token]; ok && time.Since(ent.CreatedAt) <= 20*time.Second {
			cached = ent
			hasCached = true
		}
	}
	e.pendingJSMu.Unlock()

	if !exists || pending == nil {
		if hasCached {
			return JSVerifyResult{
				Passed:      cached.Passed,
				RedirectURL: cached.RedirectURL,
				FallbackURL: cached.FallbackURL,
				FailURL:     cached.FailURL,
				FailIsFrame: cached.FailIsFrame,
				Reason:      cached.Reason,
			}
		}
		return JSVerifyResult{Reason: "challenge expired or already used"}
	}
	if pending.Timer != nil {
		pending.Timer.Stop()
	}

	ev := pending.Click
	summary := evaluateJSTelemetry(&ev, payload)
	passed := summary.Passed

	ev.RawRequest = mergeJSTelemetryIntoRawRequest(ev.RawRequest, summary)
	ev.LatencyMs = float32(time.Since(pending.CreatedAt).Microseconds()) / 1000.0

	cacheVerified := func(res JSVerifyResult) {
		e.pendingJSMu.Lock()
		if e.verifiedJS == nil {
			e.verifiedJS = make(map[string]VerifiedJSEntry)
		}
		if len(e.verifiedJS) > 5000 {
			for k, v := range e.verifiedJS {
				if time.Since(v.CreatedAt) > 20*time.Second {
					delete(e.verifiedJS, k)
				}
			}
		}
		e.verifiedJS[token] = VerifiedJSEntry{
			Passed:      res.Passed,
			RedirectURL: res.RedirectURL,
			FallbackURL: res.FallbackURL,
			FailURL:     res.FailURL,
			FailIsFrame: res.FailIsFrame,
			Reason:      res.Reason,
			CreatedAt:   time.Now(),
		}
		e.pendingJSMu.Unlock()
	}

	if !passed {
		ev.IsBot = 1
		ev.Verdict = "bot"
		ev.VerdictReason = appendVerdictReason(ev.VerdictReason, "JS-антибот: "+strings.Join(summary.Reasons, "; "))
		if pending.FailLabel != "" {
			ev.Destination = "JS-блок → " + pending.FailLabel
		} else {
			ev.Destination = "JS-блок (бот)"
		}
		res := JSVerifyResult{
			Passed:      false,
			FailURL:     pending.FailURL,
			FailIsFrame: pending.FailIsFrame,
			Reason:      ev.VerdictReason,
		}
		cacheVerified(res)
		e.emitClick(ev)
		return res
	}

	ev.VerdictReason = appendVerdictReason(ev.VerdictReason, fmt.Sprintf("JS-проверка пройдена (%d мс)", summary.ElapsedMs))
	if strings.HasPrefix(ev.Destination, "302+CH → ") {
		ev.Destination = "JS → " + strings.TrimPrefix(ev.Destination, "302+CH → ")
	} else if strings.HasPrefix(ev.Destination, "302 → ") {
		ev.Destination = "JS → " + strings.TrimPrefix(ev.Destination, "302 → ")
	} else if !strings.HasPrefix(ev.Destination, "JS → ") {
		ev.Destination = "JS → " + ev.Destination
	}

	fallbackURL := ""
	// If a custom fallback preland is configured for slow connections (>1.8s), register verified entry (TTL 60s)
	if pending.FallbackLandingID != "" {
		fbToken := uuid.NewString()
		e.verifiedFbMu.Lock()
		if len(e.verifiedFb) > 5000 {
			for k, v := range e.verifiedFb {
				if time.Since(v.CreatedAt) > 2*time.Minute {
					delete(e.verifiedFb, k)
				}
			}
		}
		e.verifiedFb[fbToken] = VerifiedFallbackEntry{
			Click:       ev,
			LandingID:   pending.FallbackLandingID,
			RedirectURL: pending.RedirectURL,
			CreatedAt:   time.Now(),
		}
		e.verifiedFbMu.Unlock()
		fallbackURL = "/t/js-fallback/" + fbToken
	}

	res := JSVerifyResult{
		Passed:      true,
		RedirectURL: pending.RedirectURL,
		FallbackURL: fallbackURL,
	}
	cacheVerified(res)
	e.emitClick(ev)
	return res
}

// ResolveVerifiedFallback looks up a verified fallback preland entry and its Landing from RAM snapshot.
func (e *Engine) ResolveVerifiedFallback(fbToken string) (*VerifiedFallbackEntry, *models.Landing) {
	fbToken = strings.TrimSpace(fbToken)
	if fbToken == "" {
		return nil, nil
	}
	e.verifiedFbMu.Lock()
	ent, ok := e.verifiedFb[fbToken]
	e.verifiedFbMu.Unlock()
	if !ok || time.Since(ent.CreatedAt) > 2*time.Minute {
		return nil, nil
	}
	snap := e.snap.Load()
	if snap == nil {
		return nil, nil
	}
	lp, exists := snap.Landings[ent.LandingID]
	if !exists {
		return nil, nil
	}
	lpCopy := lp
	return &ent, &lpCopy
}

func mergeJSTelemetryIntoRawRequest(rawJSON string, summary JSTelemetrySummary) string {
	m := map[string]any{}
	if strings.TrimSpace(rawJSON) != "" {
		_ = json.Unmarshal([]byte(rawJSON), &m)
	}
	m["jsTelemetry"] = summary
	b, err := json.Marshal(m)
	if err != nil {
		return rawJSON
	}
	return string(b)
}

// RenderJSChallengeHTML generates an ultra-lightweight (~3KB) neutral JS verification interstitial.
// - Invisible for the first 150ms (no flicker on fast connections)
// - 50ms high-entropy client-hints race + 2.5s fetch timeout
// - If affiliate offer redirect takes >1.8s:
//   - If a custom fallback preland is configured -> seamlessly loads it full-screen (0 bytes downloaded on fast connections!)
//   - Otherwise -> smoothly reveals a clean "Продолжить →" fallback button
func RenderJSChallengeHTML(token string, noscriptURL string) string {
	safeToken, _ := json.Marshal(token)
	noscriptTag := ""
	if strings.TrimSpace(noscriptURL) != "" {
		noscriptTag = fmt.Sprintf(`<noscript><meta http-equiv="refresh" content="0;url=%s"></noscript>`, html.EscapeString(noscriptURL))
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
%s
<title></title>
<style>
:root{color-scheme:dark light;--bg:#fff;--fg:#0f172a;--mut:#64748b;--btn:#2563eb}
@media(prefers-color-scheme:dark){:root{--bg:#0b0e14;--fg:#f1f5f9;--mut:#94a3b8;--btn:#3b82f6}}
html,body{margin:0;padding:0;width:100%%;height:100%%;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--fg);font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;overflow:hidden}
.box{display:flex;flex-direction:column;align-items:center;gap:14px;padding:24px;text-align:center}
.sp{width:28px;height:28px;border:2.5px solid rgba(148,163,184,.25);border-top-color:var(--btn);border-radius:50%%;opacity:0;animation:spin .75s linear infinite,show .2s ease .15s forwards}
.fb{display:none;flex-direction:column;align-items:center;gap:10px;opacity:0;animation:show .25s ease forwards}
.fb p{margin:0;font-size:13px;color:var(--mut)}
.btn{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 22px;border-radius:10px;background:var(--btn);color:#fff;text-decoration:none;font-size:14px;font-weight:600}
.fbi{position:fixed;inset:0;width:100%%;height:100%%;border:0;display:none;background:var(--bg)}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes show{to{opacity:1}}
</style>
</head>
<body>
<div class="box" id="box">
  <div class="sp" id="s"></div>
  <div class="fb" id="fb">
    <p>Перенаправление занимает чуть больше времени…</p>
    <a class="btn" id="lnk" href="#" rel="noreferrer">Продолжить →</a>
  </div>
</div>
<iframe class="fbi" id="fbi" title=""></iframe>
<script>
(async function(){
  var t0=performance.now();
  var token=%s;
  function getGPU(){
    try{
      var c=document.createElement('canvas');
      var gl=c.getContext('webgl')||c.getContext('experimental-webgl');
      if(!gl)return '';
      var ext=gl.getExtension('WEBGL_debug_renderer_info');
      return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)||''):'';
    }catch(e){return '';}
  }
  function getFP(){
    try{
      var c=document.createElement('canvas');c.width=200;c.height=36;
      var x=c.getContext('2d');
      x.textBaseline='top';x.font='14px Arial';x.fillStyle='#f60';x.fillRect(10,2,60,20);
      x.fillStyle='#069';x.fillText('TraxioFP-1.0',4,8);
      var s=c.toDataURL();var h=2166136261;
      for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
      return (h>>>0).toString(16).padStart(8,'0');
    }catch(e){return '';}
  }
  function getAutoFlags(){
    var f=[];
    try{
      if(window._phantom||window.callPhantom)f.push('phantom');
      if(window.__nightmare)f.push('nightmare');
      if(window.domAutomation||window.domAutomationController)f.push('domAutomation');
      for(var k in window){if(/^cdc_/.test(k)){f.push('chromedriver');break;}}
    }catch(e){}
    return f;
  }
  var hi={model:'',platform:'',platformVersion:'',browserFullVersion:'',architecture:'',mobile:null,formFactors:[],brands:[]};
  try{
    if(navigator.userAgentData){
      if(typeof navigator.userAgentData.mobile==='boolean')hi.mobile=navigator.userAgentData.mobile;
      if(navigator.userAgentData.platform)hi.platform=navigator.userAgentData.platform;
      if(Array.isArray(navigator.userAgentData.brands)){
        for(var bi=0;bi<navigator.userAgentData.brands.length;bi++){
          var br=navigator.userAgentData.brands[bi];
          if(br&&br.brand&&!/not.?a.?brand/i.test(br.brand))hi.brands.push(br.brand);
        }
      }
    }
    if(navigator.userAgentData&&navigator.userAgentData.getHighEntropyValues){
      var v=await Promise.race([
        navigator.userAgentData.getHighEntropyValues(['model','platform','platformVersion','fullVersionList','architecture','formFactors']),
        new Promise(function(r){setTimeout(function(){r(null)},150)})
      ]);
      if(v){
        hi.model=v.model||'';
        if(v.platform)hi.platform=v.platform;
        hi.platformVersion=v.platformVersion||'';
        hi.architecture=v.architecture||'';
        if(Array.isArray(v.formFactors))hi.formFactors=v.formFactors;
        if(Array.isArray(v.fullVersionList)){
          for(var i=0;i<v.fullVersionList.length;i++){
            var b=v.fullVersionList[i];
            if(b&&b.brand&&!/not.?a.?brand/i.test(b.brand)&&b.version){hi.browserFullVersion=b.version;if(/chrome|edge|opera|yandex|brave|vivaldi/i.test(b.brand))break;}
          }
        }
      }
    }
  }catch(e){}
  var tz='';
  try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}
  var isBrave=false;
  try{if(navigator.brave&&typeof navigator.brave.isBrave==='function'){isBrave=Boolean(await Promise.race([navigator.brave.isBrave(),new Promise(function(r){setTimeout(function(){r(false)},80)})]));}}catch(e){}
  var isTelegram=false;
  try{isTelegram=Boolean(window.TelegramWebviewProxy||window.TelegramWebview||(window.Telegram&&window.Telegram.WebApp));}catch(e){}
  var cn=navigator.connection||navigator.mozConnection||navigator.webkitConnection||{};
  var payload={
    token:token,
    model:hi.model,
    platform:hi.platform,
    platformVersion:hi.platformVersion,
    mobile:hi.mobile,
    browserFullVersion:hi.browserFullVersion,
    architecture:hi.architecture,
    formFactors:hi.formFactors,
    brands:hi.brands,
    gpu:getGPU(),
    screen:(screen.width||0)+'x'+(screen.height||0),
    screenWidth:screen.width||0,
    screenHeight:screen.height||0,
    dpr:window.devicePixelRatio||1,
    maxTouchPoints:navigator.maxTouchPoints||0,
    cpu:navigator.hardwareConcurrency||0,
    memoryGb:navigator.deviceMemory||0,
    timezone:tz,
    languages:Array.isArray(navigator.languages)?navigator.languages.slice(0,5):[],
    webdriver:Boolean(navigator.webdriver),
    automationFlags:getAutoFlags(),
    fingerprint:getFP(),
    elapsedMs:Math.round(performance.now()-t0),
    isBrave:isBrave,
    isTelegram:isTelegram,
    isIOSWebView:Boolean(window.webkit&&window.webkit.messageHandlers),
    docReferrer:document.referrer||'',
    connType:cn.type||'',
    connEffective:cn.effectiveType||'',
    connRtt:cn.rtt||0,
    connDownlink:cn.downlink||0,
    outerZero:(window.outerWidth===0&&window.outerHeight===0),
    pluginsCount:navigator.plugins?navigator.plugins.length:-1,
    hasChromeObj:Boolean(window.chrome)
  };
  async function sendVerify(timeoutMs){
    var ac=typeof AbortController!=='undefined'?new AbortController():null;
    var to=ac?setTimeout(function(){ac.abort()},timeoutMs):null;
    try{
      var res=await fetch('/t/js-verify',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload),
        credentials:'omit',
        signal:ac?ac.signal:undefined
      });
      if(to)clearTimeout(to);
      if(!res.ok)throw new Error('http_'+res.status);
      return await res.json();
    }catch(err){
      if(to)clearTimeout(to);
      throw err;
    }
  }
  var data=null;
  var netErr=false;
  try{
    data=await sendVerify(3000);
  }catch(e1){
    try{
      data=await sendVerify(4000);
    }catch(e2){
      netErr=true;
    }
  }
  if(data&&data.ok&&data.url){
    var lnk=document.getElementById('lnk');
    if(lnk)lnk.href=data.url;
    setTimeout(function(){
      if(data.fallbackUrl){
        var fbi=document.getElementById('fbi');
        var box=document.getElementById('box');
        if(fbi){fbi.src=data.fallbackUrl;fbi.style.display='block';}
        if(box)box.style.display='none';
      }else{
        var fb=document.getElementById('fb');
        if(fb)fb.style.display='flex';
      }
    },1800);
    window.location.replace(data.url);
    return;
  }
  if(data&&!data.ok&&data.failUrl){
    if(data.failFrame){
      var fbi2=document.getElementById('fbi');
      var box2=document.getElementById('box');
      if(fbi2){fbi2.src=data.failUrl;fbi2.style.display='block';}
      if(box2)box2.style.display='none';
    }else{
      window.location.replace(data.failUrl);
    }
    return;
  }
  var el=document.getElementById('s');if(el)el.style.display='none';
  if(netErr){
    var fb=document.getElementById('fb');
    var lnk=document.getElementById('lnk');
    if(lnk){lnk.href='javascript:window.location.reload()';lnk.textContent='Повторить переход';}
    if(fb)fb.style.display='flex';
  }
})();
</script>
</body>
</html>`, noscriptTag, string(safeToken))
}
