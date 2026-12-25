package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"traxio/internal/models"
)

type JSTelemetryPayload struct {
	Token              string   `json:"token"`
	Model              string   `json:"model"`
	Platform           string   `json:"platform"`
	PlatformVersion    string   `json:"platformVersion"`
	BrowserFullVersion string   `json:"browserFullVersion"`
	Architecture       string   `json:"architecture"`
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
	Click       models.ClickEvent
	RedirectURL string
	CreatedAt   time.Time
	Timer       *time.Timer
}

type PendingLPTelemetry struct {
	Click     models.ClickEvent
	CreatedAt time.Time
}

// RegisterLPTelemetryToken registers a short-lived one-time token for a local landing/preland visit
// so the auto-injected JS telemetry script can enrich the ClickHouse row with GPU/screen/timezone/fingerprint.
func (e *Engine) RegisterLPTelemetryToken(ev models.ClickEvent) string {
	token := uuid.NewString()
	e.lpTelMu.Lock()
	if len(e.lpTel) > 20000 {
		for k, v := range e.lpTel {
			if time.Since(v.CreatedAt) > 10*time.Minute {
				delete(e.lpTel, k)
			}
		}
	}
	e.lpTel[token] = PendingLPTelemetry{Click: ev, CreatedAt: time.Now()}
	e.lpTelMu.Unlock()
	return token
}

func evaluateJSTelemetry(ev *models.ClickEvent, payload JSTelemetryPayload) JSTelemetrySummary {
	if m := strings.TrimSpace(payload.Model); m != "" {
		ev.DeviceModel = m
	}
	if pv := strings.TrimSpace(payload.PlatformVersion); pv != "" {
		if ev.OS == "Windows" {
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
		} else if ev.OSVersion == "" {
			ev.OSVersion = pv
		}
	}
	if bv := strings.TrimSpace(payload.BrowserFullVersion); bv != "" {
		ev.BrowserVersion = bv
	}

	risk := 0
	reasons := make([]string, 0, 4)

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

// ApplyLPTelemetry enriches a local preland/landing click in ClickHouse with browser JS telemetry.
func (e *Engine) ApplyLPTelemetry(ctx context.Context, payload JSTelemetryPayload) {
	token := strings.TrimSpace(payload.Token)
	if token == "" {
		return
	}
	e.lpTelMu.Lock()
	pending, ok := e.lpTel[token]
	if ok {
		delete(e.lpTel, token)
	}
	e.lpTelMu.Unlock()
	if !ok {
		return
	}

	ev := pending.Click
	summary := evaluateJSTelemetry(&ev, payload)
	ev.RawRequest = mergeJSTelemetryIntoRawRequest(ev.RawRequest, summary)
	if !summary.Passed {
		ev.IsBot = 1
		ev.Verdict = "bot"
		ev.VerdictReason = "JS-антибот (преленд): " + strings.Join(summary.Reasons, "; ")
	}

	// Update click row in ClickHouse asynchronously (wait briefly in case batch insert is flushing)
	go func(updated models.ClickEvent) {
		time.Sleep(1500 * time.Millisecond)
		qCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = e.store.CH.Exec(qCtx, `
			ALTER TABLE traxio.clicks
			UPDATE
				device_model = ?,
				os_version = ?,
				browser_version = ?,
				is_bot = ?,
				verdict = ?,
				verdict_reason = ?,
				raw_request = ?
			WHERE click_id = ?
		`,
			updated.DeviceModel,
			updated.OSVersion,
			updated.BrowserVersion,
			updated.IsBot,
			updated.Verdict,
			updated.VerdictReason,
			updated.RawRequest,
			updated.ClickID,
		)
	}(ev)
}

// CreateJSChallenge registers a one-time JS verification challenge for a click.
// If the client does not execute JS within 12s (e.g. curl/Python/preview crawler),
// the click is recorded once as a bot without ever exposing the offer URL.
func (e *Engine) CreateJSChallenge(ev models.ClickEvent, redirectURL string) string {
	token := uuid.NewString()

	pending := &PendingJSChallenge{
		Click:       ev,
		RedirectURL: redirectURL,
		CreatedAt:   time.Now(),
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
		click.VerdictReason = "JS-проверка не пройдена (клиент не выполнил JavaScript)"
		click.Destination = "JS-блок (нет JS)"
		e.emitClick(click)
	})

	e.pendingJSMu.Lock()
	// Cap pending map against flood attacks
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

	return token
}

func (e *Engine) emitClick(ev models.ClickEvent) {
	select {
	case e.clickCh <- ev:
	default:
		log.Printf("click buffer full, dropping click %s", ev.ClickID)
	}
	e.publishLog(ev)
}

// VerifyJSChallenge evaluates browser telemetry, enriches the click event,
// records it once into ClickHouse + Live Logs, and returns the redirect URL only if passed.
func (e *Engine) VerifyJSChallenge(payload JSTelemetryPayload) (passed bool, redirectURL string, reason string) {
	token := strings.TrimSpace(payload.Token)
	if token == "" {
		return false, "", "missing token"
	}

	e.pendingJSMu.Lock()
	pending, exists := e.pendingJS[token]
	if exists {
		delete(e.pendingJS, token)
	}
	e.pendingJSMu.Unlock()

	if !exists || pending == nil {
		return false, "", "challenge expired or already used"
	}
	if pending.Timer != nil {
		pending.Timer.Stop()
	}

	ev := pending.Click
	summary := evaluateJSTelemetry(&ev, payload)
	passed = summary.Passed

	// Attach jsTelemetry into RawRequest JSON without breaking ClickHouse schema
	ev.RawRequest = mergeJSTelemetryIntoRawRequest(ev.RawRequest, summary)
	ev.LatencyMs = float32(time.Since(pending.CreatedAt).Microseconds()) / 1000.0

	if !passed {
		ev.IsBot = 1
		ev.Verdict = "bot"
		ev.VerdictReason = "JS-антибот: " + strings.Join(summary.Reasons, "; ")
		ev.Destination = "JS-блок (бот)"
		e.emitClick(ev)
		return false, "", ev.VerdictReason
	}

	if strings.HasPrefix(ev.Destination, "302 → ") {
		ev.Destination = "JS → " + strings.TrimPrefix(ev.Destination, "302 → ")
	} else if !strings.HasPrefix(ev.Destination, "JS → ") {
		ev.Destination = "JS → " + ev.Destination
	}
	e.emitClick(ev)
	return true, pending.RedirectURL, ""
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

// RenderJSChallengeHTML generates an ultra-lightweight (~2.8KB) neutral JS verification interstitial.
// - Invisible for the first 150ms (no flicker on fast connections)
// - 50ms high-entropy client-hints race + 2.5s fetch timeout
// - If affiliate offer redirect takes >1.8s, smoothly reveals a clean "Продолжить →" fallback button
func RenderJSChallengeHTML(token string) string {
	safeToken, _ := json.Marshal(token)
	return fmt.Sprintf(`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
<title></title>
<style>
:root{color-scheme:dark light;--bg:#fff;--fg:#0f172a;--mut:#64748b;--btn:#2563eb}
@media(prefers-color-scheme:dark){:root{--bg:#0b0e14;--fg:#f1f5f9;--mut:#94a3b8;--btn:#3b82f6}}
html,body{margin:0;padding:0;width:100%%;height:100%%;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--fg);font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif}
.box{display:flex;flex-direction:column;align-items:center;gap:14px;padding:24px;text-align:center}
.sp{width:28px;height:28px;border:2.5px solid rgba(148,163,184,.25);border-top-color:var(--btn);border-radius:50%%;opacity:0;animation:spin .75s linear infinite,show .2s ease .15s forwards}
.fb{display:none;flex-direction:column;align-items:center;gap:10px;opacity:0;animation:show .25s ease forwards}
.fb p{margin:0;font-size:13px;color:var(--mut)}
.btn{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 22px;border-radius:10px;background:var(--btn);color:#fff;text-decoration:none;font-size:14px;font-weight:600}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes show{to{opacity:1}}
</style>
</head>
<body>
<div class="box">
  <div class="sp" id="s"></div>
  <div class="fb" id="fb">
    <p>Перенаправление занимает чуть больше времени…</p>
    <a class="btn" id="lnk" href="#" rel="noreferrer">Продолжить →</a>
  </div>
</div>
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
  var hi={model:'',platform:'',platformVersion:'',browserFullVersion:'',architecture:''};
  try{
    if(navigator.userAgentData&&navigator.userAgentData.getHighEntropyValues){
      var v=await Promise.race([
        navigator.userAgentData.getHighEntropyValues(['model','platform','platformVersion','fullVersionList','architecture']),
        new Promise(function(r){setTimeout(function(){r(null)},50)})
      ]);
      if(v){
        hi.model=v.model||'';
        hi.platform=v.platform||'';
        hi.platformVersion=v.platformVersion||'';
        hi.architecture=v.architecture||'';
        if(Array.isArray(v.fullVersionList)){
          for(var i=0;i<v.fullVersionList.length;i++){
            var b=v.fullVersionList[i];
            if(b&&b.brand&&!/not.?a.?brand/i.test(b.brand)&&b.version){hi.browserFullVersion=b.version;if(/chrome|edge|opera|yandex/i.test(b.brand))break;}
          }
        }
      }
    }
  }catch(e){}
  var tz='';
  try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}
  var payload={
    token:token,
    model:hi.model,
    platform:hi.platform,
    platformVersion:hi.platformVersion,
    browserFullVersion:hi.browserFullVersion,
    architecture:hi.architecture,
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
    elapsedMs:Math.round(performance.now()-t0)
  };
  try{
    var ac=typeof AbortController!=='undefined'?new AbortController():null;
    var to=ac?setTimeout(function(){ac.abort()},2500):null;
    var res=await fetch('/t/js-verify',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),
      credentials:'omit',
      signal:ac?ac.signal:undefined
    });
    if(to)clearTimeout(to);
    var data=await res.json();
    if(data&&data.ok&&data.url){
      var lnk=document.getElementById('lnk');
      if(lnk)lnk.href=data.url;
      setTimeout(function(){
        var fb=document.getElementById('fb');
        if(fb)fb.style.display='flex';
      },1800);
      window.location.replace(data.url);
      return;
    }
  }catch(e){}
  var el=document.getElementById('s');if(el)el.style.display='none';
})();
</script>
</body>
</html>`, string(safeToken))
}
