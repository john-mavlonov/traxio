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

func (m *Manager) ServeLocalLanding(w http.ResponseWriter, landing *models.Landing, click models.ClickEvent, offerURL string, lpToken string) error {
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
	if offerURL != "" {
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
	replacer := strings.NewReplacer(
		"{subid}", click.ClickID,
		"{offer}", offerLink,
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

	// Automatically inject invisible Honeypot link + full JS telemetry script into ANY uploaded preland/landing ZIP
	inject := fmt.Sprintf(
		`<a href="/hp/%s" style="position:absolute;left:-9999px;opacity:0;pointer-events:none" tabindex="-1" aria-hidden="true">.</a>`+
			`<script>(async function(){try{var t0=performance.now(),tok=%q;if(!tok)return;`+
			`function gG(){try{var c=document.createElement('canvas'),g=c.getContext('webgl')||c.getContext('experimental-webgl');if(!g)return '';var e=g.getExtension('WEBGL_debug_renderer_info');return e?String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)||''):'';}catch(e){return '';}}`+
			`function gF(){try{var c=document.createElement('canvas');c.width=200;c.height=36;var x=c.getContext('2d');x.textBaseline='top';x.font='14px Arial';x.fillStyle='#f60';x.fillRect(10,2,60,20);x.fillStyle='#069';x.fillText('TraxioFP-1.0',4,8);var s=c.toDataURL(),h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}catch(e){return '';}}`+
			`function gA(){var f=[];try{if(window._phantom||window.callPhantom)f.push('phantom');if(window.__nightmare)f.push('nightmare');if(window.domAutomation||window.domAutomationController)f.push('domAutomation');for(var k in window){if(/^cdc_/.test(k)){f.push('chromedriver');break;}}}catch(e){}return f;}`+
			`var hi={model:'',platform:'',platformVersion:'',browserFullVersion:'',architecture:''};`+
			`try{if(navigator.userAgentData&&navigator.userAgentData.getHighEntropyValues){var v=await Promise.race([navigator.userAgentData.getHighEntropyValues(['model','platform','platformVersion','fullVersionList','architecture']),new Promise(function(r){setTimeout(function(){r(null)},60)})]);if(v){hi.model=v.model||'';hi.platform=v.platform||'';hi.platformVersion=v.platformVersion||'';hi.architecture=v.architecture||'';if(Array.isArray(v.fullVersionList)){for(var i=0;i<v.fullVersionList.length;i++){var b=v.fullVersionList[i];if(b&&b.brand&&!/not.?a.?brand/i.test(b.brand)&&b.version){hi.browserFullVersion=b.version;if(/chrome|edge|opera|yandex/i.test(b.brand))break;}}}}}}catch(e){}`+
			`var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}`+
			`var body=JSON.stringify({token:tok,model:hi.model,platform:hi.platform,platformVersion:hi.platformVersion,browserFullVersion:hi.browserFullVersion,architecture:hi.architecture,gpu:gG(),screen:(screen.width||0)+'x'+(screen.height||0),screenWidth:screen.width||0,screenHeight:screen.height||0,dpr:window.devicePixelRatio||1,maxTouchPoints:navigator.maxTouchPoints||0,cpu:navigator.hardwareConcurrency||0,memoryGb:navigator.deviceMemory||0,timezone:tz,languages:Array.isArray(navigator.languages)?navigator.languages.slice(0,5):[],webdriver:Boolean(navigator.webdriver),automationFlags:gA(),fingerprint:gF(),elapsedMs:Math.round(performance.now()-t0)});`+
			`fetch('/t/lp-telemetry',{method:'POST',headers:{'Content-Type':'application/json'},body:body,keepalive:true,credentials:'omit'}).catch(function(){});`+
			`}catch(e){}})();</script>`,
		click.ClickID, lpToken,
	)
	if strings.Contains(strings.ToLower(html), "</body>") {
		html = strings.Replace(html, "</body>", inject+"</body>", 1)
	} else {
		html += inject
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(html))
	return nil
}

func (m *Manager) AssetHandler() http.Handler {
	return http.StripPrefix("/lp-assets/", http.FileServer(http.Dir(m.baseDir)))
}
