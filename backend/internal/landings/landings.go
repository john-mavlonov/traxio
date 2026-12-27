package landings

import (
	"archive/zip"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"traxio/internal/models"
)

type Manager struct {
	baseDir string
}

func NewManager(storageDir string) *Manager {
	dir := filepath.Join(storageDir, "landings")
	_ = os.MkdirAll(dir, 0o755)
	return &Manager{baseDir: dir}
}

func (m *Manager) ExtractZip(landingID string, zipPath string) (string, int64, error) {
	destDir := filepath.Join(m.baseDir, landingID)
	_ = os.RemoveAll(destDir)
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return "", 0, err
	}

	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return "", 0, fmt.Errorf("open zip: %w", err)
	}
	defer r.Close()

	var totalSize int64
	cleanBase := filepath.Clean(destDir) + string(os.PathSeparator)

	for _, f := range r.File {
		targetPath := filepath.Join(destDir, f.Name)
		if !strings.HasPrefix(filepath.Clean(targetPath)+string(os.PathSeparator), cleanBase) &&
			filepath.Clean(targetPath) != filepath.Clean(destDir) {
			return "", 0, fmt.Errorf("illegal file path in zip: %s", f.Name)
		}

		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(targetPath, 0o755); err != nil {
				return "", 0, err
			}
			continue
		}

		if err := os.MkdirAll(filepath.Dir(targetPath), 0o755); err != nil {
			return "", 0, err
		}

		src, err := f.Open()
		if err != nil {
			return "", 0, err
		}
		dst, err := os.OpenFile(targetPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			_ = src.Close()
			return "", 0, err
		}
		n, err := io.Copy(dst, io.LimitReader(src, 50<<20)) // 50MB per file cap
		_ = dst.Close()
		_ = src.Close()
		if err != nil {
			return "", 0, err
		}
		totalSize += n
	}

	return destDir, totalSize, nil
}

func (m *Manager) ServeLocalLanding(w http.ResponseWriter, landing *models.Landing, click models.ClickEvent, offerURL string, lpToken string, hideOfferUntilJS bool, topTarget bool) error {
	dir := landing.StoragePath
	if dir == "" {
		dir = filepath.Join(m.baseDir, landing.ID)
	}

	indexFile := filepath.Join(dir, "index.html")
	if _, err := os.Stat(indexFile); err != nil {
		indexFile = filepath.Join(dir, "index.htm")
	}

	raw, err := os.ReadFile(indexFile)
	if err != nil {
		return fmt.Errorf("landing index.html not found: %w", err)
	}

	offerLink := offerURL
	if offerURL != "" && !strings.HasPrefix(offerURL, "/lp-click?") {
		offerLink = fmt.Sprintf(
			"/lp-click?subid=%s&cid=%s&lid=%s&oid=%s&to=%s",
			url.QueryEscape(click.ClickID),
			url.QueryEscape(click.CampaignID),
			url.QueryEscape(landing.ID),
			url.QueryEscape(click.OfferID),
			url.QueryEscape(offerURL),
		)
	}

	html := string(raw)
	if hideOfferUntilJS {
		// Hide real offer link from HTML source until JS anti-bot check passes in background!
		html = strings.ReplaceAll(html, `href="{offer}"`, `href="#" data-tx-offer="1"`)
		html = strings.ReplaceAll(html, `href='{offer}'`, `href="#" data-tx-offer="1"`)
	} else if topTarget {
		html = strings.ReplaceAll(html, `href="{offer}"`, `href="{offer}" target="_top"`)
		html = strings.ReplaceAll(html, `href='{offer}'`, `href='{offer}' target="_top"`)
	}

	effectiveOffer := offerLink
	if hideOfferUntilJS {
		effectiveOffer = "#"
	}
	replacer := strings.NewReplacer(
		"{subid}", click.ClickID,
		"{offer}", effectiveOffer,
		"{country}", click.Country,
		"{city}", click.City,
		"{sub_id_1}", click.SubID1,
		"{keyword}", click.Keyword,
	)
	html = replacer.Replace(html)

	baseTag := fmt.Sprintf(`<base href="/lp-assets/%s/">`, landing.ID)
	if strings.Contains(strings.ToLower(html), "<head>") {
		html = strings.Replace(html, "<head>", "<head>"+baseTag, 1)
	} else {
		html = baseTag + html
	}

	// Automatically inject invisible Honeypot link + full JS telemetry (& hidden-offer release when hideOfferUntilJS=true)
	inject := fmt.Sprintf(
		`<a href="/hp/%s" style="position:absolute;left:-9999px;opacity:0;pointer-events:none" tabindex="-1" aria-hidden="true">.</a>`+
			`<script>(function(){try{var t0=performance.now(),tok=%q,hide=%t;if(!tok)return;`+
			`function gG(){try{var c=document.createElement('canvas'),g=c.getContext('webgl')||c.getContext('experimental-webgl');if(!g)return '';var e=g.getExtension('WEBGL_debug_renderer_info');return e?String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)||''):'';}catch(e){return '';}}`+
			`function gF(){try{var c=document.createElement('canvas');c.width=200;c.height=36;var x=c.getContext('2d');x.textBaseline='top';x.font='14px Arial';x.fillStyle='#f60';x.fillRect(10,2,60,20);x.fillStyle='#069';x.fillText('TraxioFP-1.0',4,8);var s=c.toDataURL(),h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}catch(e){return '';}}`+
			`function gA(){var f=[];try{if(window._phantom||window.callPhantom)f.push('phantom');if(window.__nightmare)f.push('nightmare');if(window.domAutomation||window.domAutomationController)f.push('domAutomation');for(var k in window){if(/^cdc_/.test(k)){f.push('chromedriver');break;}}}catch(e){}return f;}`+
			`var verifiedUrl='';var readyP=(async function(){`+
			`var hi={model:'',platform:'',platformVersion:'',browserFullVersion:'',architecture:'',mobile:null};`+
			`try{if(navigator.userAgentData){if(typeof navigator.userAgentData.mobile==='boolean')hi.mobile=navigator.userAgentData.mobile;if(navigator.userAgentData.platform)hi.platform=navigator.userAgentData.platform;}if(navigator.userAgentData&&navigator.userAgentData.getHighEntropyValues){var v=await Promise.race([navigator.userAgentData.getHighEntropyValues(['model','platform','platformVersion','fullVersionList','architecture']),new Promise(function(r){setTimeout(function(){r(null)},150)})]);if(v){hi.model=v.model||'';if(v.platform)hi.platform=v.platform;hi.platformVersion=v.platformVersion||'';hi.architecture=v.architecture||'';if(Array.isArray(v.fullVersionList)){for(var i=0;i<v.fullVersionList.length;i++){var b=v.fullVersionList[i];if(b&&b.brand&&!/not.?a.?brand/i.test(b.brand)&&b.version){hi.browserFullVersion=b.version;if(/chrome|edge|opera|yandex/i.test(b.brand))break;}}}}}}catch(e){}`+
			`var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}`+
			`var isB=false;try{if(navigator.brave&&typeof navigator.brave.isBrave==='function'){isB=Boolean(await Promise.race([navigator.brave.isBrave(),new Promise(function(r){setTimeout(function(){r(false)},80)})]));}}catch(e){}`+
			`var isT=false;try{isT=Boolean(window.TelegramWebviewProxy||window.TelegramWebview||(window.Telegram&&window.Telegram.WebApp));}catch(e){}`+
			`var cn=navigator.connection||navigator.mozConnection||navigator.webkitConnection||{};`+
			`var body=JSON.stringify({token:tok,model:hi.model,platform:hi.platform,platformVersion:hi.platformVersion,mobile:hi.mobile,browserFullVersion:hi.browserFullVersion,architecture:hi.architecture,gpu:gG(),screen:(screen.width||0)+'x'+(screen.height||0),screenWidth:screen.width||0,screenHeight:screen.height||0,dpr:window.devicePixelRatio||1,maxTouchPoints:navigator.maxTouchPoints||0,cpu:navigator.hardwareConcurrency||0,memoryGb:navigator.deviceMemory||0,timezone:tz,languages:Array.isArray(navigator.languages)?navigator.languages.slice(0,5):[],webdriver:Boolean(navigator.webdriver),automationFlags:gA(),fingerprint:gF(),elapsedMs:Math.round(performance.now()-t0),isBrave:isB,isTelegram:isT,isIOSWebView:Boolean(window.webkit&&window.webkit.messageHandlers),docReferrer:document.referrer||'',connType:cn.type||'',connEffective:cn.effectiveType||'',connRtt:cn.rtt||0,connDownlink:cn.downlink||0,outerZero:(window.outerWidth===0&&window.outerHeight===0),pluginsCount:navigator.plugins?navigator.plugins.length:-1,hasChromeObj:Boolean(window.chrome)});`+
			`var res=await fetch('/t/lp-telemetry',{method:'POST',headers:{'Content-Type':'application/json'},body:body,keepalive:!hide,credentials:'omit'});`+
			`var d=await res.json().catch(function(){return null;});`+
			`if(hide&&d&&d.ok&&d.url){verifiedUrl=d.url;document.querySelectorAll('[data-tx-offer]').forEach(function(el){el.setAttribute('href',d.url);});}`+
			`return verifiedUrl;})();`+
			`if(hide){document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('[data-tx-offer]'):null;if(!a)return;if(verifiedUrl){a.setAttribute('href',verifiedUrl);return;}e.preventDefault();readyP.then(function(u){if(u)window.location.href=u;});});}`+
			`}catch(e){}})();</script>`,
		click.ClickID, lpToken, hideOfferUntilJS,
	)
	if strings.Contains(strings.ToLower(html), "</body>") {
		html = strings.Replace(html, "</body>", inject+"</body>", 1)
	} else {
		html += inject
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(html))
	return nil
}

// ServePreview renders a local ZIP landing for Admin UI preview without recording clicks or injecting telemetry.
func (m *Manager) ServePreview(w http.ResponseWriter, landing *models.Landing) error {
	dir := landing.StoragePath
	if dir == "" {
		dir = filepath.Join(m.baseDir, landing.ID)
	}
	indexFile := filepath.Join(dir, "index.html")
	if _, err := os.Stat(indexFile); err != nil {
		indexFile = filepath.Join(dir, "index.htm")
	}
	raw, err := os.ReadFile(indexFile)
	if err != nil {
		return fmt.Errorf("landing index.html not found: %w", err)
	}
	html := string(raw)
	replacer := strings.NewReplacer(
		"{subid}", "preview-click-id",
		"{offer}", "javascript:alert('Предпросмотр TRAXIO: кнопка перехода на оффер работает!')",
		"{country}", "RU",
		"{city}", "Москва",
		"{sub_id_1}", "preview_sub1",
		"{keyword}", "preview_kw",
	)
	html = replacer.Replace(html)
	baseTag := fmt.Sprintf(`<base href="/lp-assets/%s/">`, landing.ID)
	if strings.Contains(strings.ToLower(html), "<head>") {
		html = strings.Replace(html, "<head>", "<head>"+baseTag, 1)
	} else {
		html = baseTag + html
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(html))
	return nil
}

func (m *Manager) AssetHandler() http.Handler {
	fs := http.StripPrefix("/lp-assets/", http.FileServer(http.Dir(m.baseDir)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
		rel := strings.TrimPrefix(r.URL.Path, "/lp-assets/")
		cleanRel := filepath.Clean("/" + rel)
		lower := strings.ToLower(cleanRel)
		// Block directory listings and direct downloads of HTML/source/archive files
		if rel == "" || strings.HasSuffix(r.URL.Path, "/") ||
			strings.HasSuffix(lower, ".html") || strings.HasSuffix(lower, ".htm") ||
			strings.HasSuffix(lower, ".zip") || strings.HasSuffix(lower, ".php") ||
			strings.HasSuffix(lower, ".env") {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		fullPath := filepath.Join(m.baseDir, filepath.FromSlash(strings.TrimPrefix(cleanRel, "/")))
		if info, err := os.Stat(fullPath); err == nil && info.IsDir() {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		fs.ServeHTTP(w, r)
	})
}
