package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"traxio/internal/analytics"
	"traxio/internal/config"
	"traxio/internal/db"
	"traxio/internal/engine"
	"traxio/internal/landings"
	"traxio/internal/models"
	"traxio/internal/postback"
)

type chRefererEntry struct {
	Referer   string
	CreatedAt time.Time
}

const acceptCHHeaderValue = "Sec-CH-UA-Model, Sec-CH-UA-Platform-Version, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Form-Factors"

type Server struct {
	cfg           *config.Config
	store         *db.Store
	engine        *engine.Engine
	landings      *landings.Manager
	postback      *postback.Service
	analytics     *analytics.Service
	router        chi.Router
	instanceID    string
	updateCache   UpdateCache
	frontendProxy *httputil.ReverseProxy
	chRefMu       sync.Mutex
	chRefMap      map[string]chRefererEntry
}

func NewServer(
	cfg *config.Config,
	store *db.Store,
	eng *engine.Engine,
	lpMgr *landings.Manager,
	pbSvc *postback.Service,
	anSvc *analytics.Service,
) *Server {
	feTarget := strings.TrimSpace(os.Getenv("FRONTEND_UPSTREAM"))
	if feTarget == "" {
		feTarget = "http://frontend:80"
	}
	feURL, _ := url.Parse(feTarget)
	s := &Server{
		cfg:           cfg,
		store:         store,
		engine:        eng,
		landings:      lpMgr,
		postback:      pbSvc,
		analytics:     anSvc,
		instanceID:    uuid.NewString(),
		frontendProxy: httputil.NewSingleHostReverseProxy(feURL),
		chRefMap:      make(map[string]chRefererEntry),
	}
	s.setupRoutes()
	return s
}

func (s *Server) Handler() http.Handler {
	return s.router
}

func (s *Server) setupRoutes() {
	r := chi.NewRouter()
	r.Use(middleware.Recoverer)
	r.Use(middleware.RealIP)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"},
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Health & Caddy On-Demand TLS verification
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "traxio"})
	})
	r.Get("/internal/caddy/ask", s.handleCaddyAsk)

	// Incoming S2S Postback, LP click, Honeypot (#6), JS Fingerprint (#2), Public Shortener (#28)
	r.Get("/postback", s.postback.HandleIncoming)
	r.Post("/postback", s.postback.HandleIncoming)
	r.Get("/lp-click", s.handleLPClick)
	r.Get("/hp/{clickId}", s.handleHoneypot)
	r.Get("/api/fp", s.handleJSFingerprint)
	r.Get("/api/public/admin-check", s.handlePublicAdminCheck)
	r.Post("/api/public/shorten", s.handlePublicShorten)
	r.Get("/api/public/domain-verify", s.handlePublicDomainVerify)
	r.Handle("/lp-assets/*", s.landings.AssetHandler())

	// Click Engine endpoints (alias / token / PHP client API)
	r.Get("/t/{alias}", s.handleTrackClick)
	r.Post("/t/js-verify", s.handleJSVerify)
	r.Get("/t/js-fallback/{token}", s.handleJSFallbackPreland)
	r.Post("/t/lp-telemetry", s.handleLPTelemetry)
	r.Get("/click/{alias}", s.handleTrackClick)
	r.Get("/api/click", s.handleClientAPIClick)

	// Public Auth
	r.Post("/api/auth/login", s.handleLogin)

	// Protected Admin API
	r.Route("/api", func(api chi.Router) {
		api.Use(s.authMiddleware)

		api.Get("/auth/me", s.handleMe)
		api.Put("/auth/credentials", s.handleUpdateCredentials)
		api.Get("/auth/2fa", s.handle2FAStatus)
		api.Post("/auth/2fa/setup", s.handle2FASetup)
		api.Post("/auth/2fa/enable", s.handle2FAEnable)
		api.Post("/auth/2fa/disable", s.handle2FADisable)
		api.Get("/audit", s.handleListAuditLogs)

		// Dashboard, Reports, Logs, Postbacks, Costs, BotDB
		api.Get("/dashboard", s.handleDashboard)
		api.Post("/reports/query", s.handleReportQuery)
		api.Get("/logs", s.handleLogs)
		api.Get("/logs/stream", s.handleLogsSSE)
		api.Get("/postbacks", s.handleListPostbackLogs)
		api.Delete("/postbacks/{id}", s.handleDeletePostbackLog)
		api.Get("/conversions", s.handleListConversions)
		api.Put("/conversions/{clickId}", s.handleUpdateConversion)
		api.Delete("/conversions/{clickId}", s.handleDeleteConversion)
		api.Post("/costs/update", s.handleUpdateCosts)
		api.Get("/botdb/status", s.handleBotDBStatus)
		api.Post("/botdb/refresh", s.handleBotDBRefresh)
		api.Get("/botdb/rules", s.handleGetBotDBRules)
		api.Put("/botdb/rules", s.handleSaveBotDBRules)
		api.Post("/botdb/quick-add", s.handleQuickAddBotDB)
		api.Post("/botdb/quick-remove", s.handleQuickRemoveBotDB)
		api.Get("/botdb/check", s.handleCheckBotDB)
		api.Get("/devicedb/status", s.handleDeviceDBStatus)
		api.Post("/devicedb/refresh", s.handleDeviceDBRefresh)

		// Campaigns & Streams
		api.Get("/campaigns", s.handleListCampaigns)
		api.Post("/campaigns", s.handleCreateCampaign)
		api.Put("/campaigns/{id}", s.handleUpdateCampaign)
		api.Delete("/campaigns/{id}", s.handleDeleteCampaign)
		api.Post("/campaigns/{id}/simulate", s.handleSimulateClick)
		api.Post("/campaigns/{id}/streams/reorder", s.handleReorderStreams)

		api.Post("/campaigns/{id}/streams", s.handleCreateStream)
		api.Put("/streams/{id}", s.handleUpdateStream)
		api.Get("/streams/{id}/history", s.handleListStreamHistory)
		api.Delete("/streams/{id}", s.handleDeleteStream)
		api.Post("/streams/{id}/clone", s.handleCloneStream)

		// Dictionaries (Custom Filter Options + Live Traffic Values + Full World GeoIP Search)
		api.Get("/dictionaries", s.handleListCustomDictionaries)
		api.Get("/dictionaries/live", s.handleListLiveDictionaries)
		api.Get("/dictionaries/geo", s.handleSearchGeoDictionaries)
		api.Get("/dictionaries/devices", s.handleSearchDeviceDictionaries)
		api.Post("/dictionaries/{key}", s.handleAddCustomDictionaryOption)

		// Landings (including ZIP upload & safe preview)
		api.Get("/landings", s.handleListLandings)
		api.Post("/landings", s.handleCreateLanding)
		api.Put("/landings/{id}", s.handleUpdateLanding)
		api.Delete("/landings/{id}", s.handleDeleteLanding)
		api.Get("/landings/{id}/preview", s.handlePreviewLanding)

		// Offers, Networks, Sources, Domains
		api.Get("/offers", s.handleListOffers)
		api.Post("/offers", s.handleCreateOffer)
		api.Put("/offers/{id}", s.handleUpdateOffer)
		api.Delete("/offers/{id}", s.handleDeleteOffer)

		api.Get("/networks", s.handleListNetworks)
		api.Post("/networks", s.handleCreateNetwork)
		api.Put("/networks/{id}", s.handleUpdateNetwork)
		api.Delete("/networks/{id}", s.handleDeleteNetwork)

		api.Get("/sources", s.handleListSources)
		api.Post("/sources", s.handleCreateSource)
		api.Put("/sources/{id}", s.handleUpdateSource)
		api.Delete("/sources/{id}", s.handleDeleteSource)

		api.Get("/domains", s.handleListDomains)
		api.Post("/domains", s.handleCreateDomain)
		api.Put("/domains/{id}", s.handleUpdateDomain)
		api.Post("/domains/{id}/check", s.handleCheckDomain)
		api.Post("/domains/{id}/issue-ssl", s.handleIssueDomainSSL)
		api.Delete("/domains/{id}", s.handleDeleteDomain)

		// UI Preferences, System Settings & Updates
		api.Get("/preferences/{key}", s.handleGetPreference)
		api.Put("/preferences/{key}", s.handleSavePreference)
		api.Get("/settings", s.handleGetSettings)
		api.Put("/settings", s.handleSaveSettings)
		api.Get("/updates/status", s.handleGetUpdateStatus)
		api.Get("/updates/agent-status", s.handleGetUpdaterAgentStatus)
		api.Post("/updates/check", s.handleCheckUpdatesNow)
		api.Put("/updates/config", s.handleSaveUpdateConfig)
		api.Post("/updates/apply", s.handleApplyUpdate)
	})

	// Clean Keitaro-style root alias (/<alias>): serves campaign if alias exists, otherwise proxies to Frontend (Admin or LinkCut 404)
	r.Get("/{alias}", s.handleRootAlias)
	r.Get("/", s.handleRootFallback)

	s.router = r
}

func (s *Server) handleCaddyAsk(w http.ResponseWriter, r *http.Request) {
	domain := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("domain")))
	if domain == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	var exists bool
	_ = s.store.PG.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM domains WHERE lower(domain) = $1)`, domain).Scan(&exists)
	if exists {
		w.WriteHeader(http.StatusOK)
		return
	}
	w.WriteHeader(http.StatusForbidden)
}

func (s *Server) handleRootFallback(w http.ResponseWriter, r *http.Request) {
	// If this domain has an explicit Default Campaign (Index Page) assigned, execute it on /
	if camp, _ := s.engine.ResolveDomainDefault(r.Host); camp != nil {
		s.handleTrackClick(w, r)
		return
	}
	if s.frontendProxy != nil {
		s.frontendProxy.ServeHTTP(w, r)
		return
	}
	http.NotFound(w, r)
}

func (s *Server) handleRootAlias(w http.ResponseWriter, r *http.Request) {
	alias := strings.TrimSpace(chi.URLParam(r, "alias"))

	// 1. Check if this path is the configured secret admin_path (default /admin)
	adminPath := "/admin"
	var saved string
	if err := s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key='admin_path'`).Scan(&saved); err == nil && strings.TrimSpace(saved) != "" {
		adminPath = strings.TrimSpace(saved)
	}
	adminPath = "/" + strings.Trim(strings.ToLower(adminPath), "/")
	if "/"+strings.ToLower(alias) == adminPath {
		if s.frontendProxy != nil {
			s.frontendProxy.ServeHTTP(w, r)
			return
		}
	}

	// 2. Check if a campaign with this exact alias exists in RAM
	token := r.URL.Query().Get("token")
	if camp, _ := s.engine.ResolveCampaign(alias, token, ""); camp != nil {
		s.handleTrackClick(w, r)
		return
	}

	// 3. Not a campaign alias -> proxy to Frontend SPA (renders LinkCut 404 page)
	if s.frontendProxy != nil {
		s.frontendProxy.ServeHTTP(w, r)
		return
	}
	http.NotFound(w, r)
}

func (s *Server) handleTrackClick(w http.ResponseWriter, r *http.Request) {
	// Ignore browser Omnibox prefetch / prerender & HEAD probes so 1 real visit = 1 click (never 2!)
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	secPurpose := strings.ToLower(r.Header.Get("Sec-Purpose") + " " + r.Header.Get("Purpose") + " " + r.Header.Get("X-Moz"))
	if strings.Contains(secPurpose, "prefetch") || strings.Contains(secPurpose, "prerender") {
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
		return
	}

	alias := chi.URLParam(r, "alias")
	q := r.URL.Query()
	chFlag := strings.TrimSpace(q.Get("_ch"))
	if chFlag != "" {
		// Strip internal _ch marker before routing so it never leaks to offers or logs
		q.Del("_ch")
		r.URL.RawQuery = q.Encode()
		if chFlag != "1" && strings.TrimSpace(r.Header.Get("Referer")) == "" {
			s.chRefMu.Lock()
			if ent, ok := s.chRefMap[chFlag]; ok {
				delete(s.chRefMap, chFlag)
				if time.Since(ent.CreatedAt) <= 15*time.Second && ent.Referer != "" {
					r.Header.Set("Referer", ent.Referer)
				}
			}
			s.chRefMu.Unlock()
		}
	}

	token := q.Get("token")
	camp, snap := s.engine.ResolveCampaign(alias, token, r.Host)
	if camp == nil {
		http.NotFound(w, r)
		return
	}

	// Optional Smart 302 with Client Hints:
	// On first HTTPS visit from Chromium without high-entropy hints, issue a fast same-origin 302 with Accept-CH
	// without recording a click so the 2nd hop arrives with exact Android model, OS version, and Form-Factors.
	// Note: browsers only send Sec-CH-UA in Secure Context (HTTPS/localhost), so Sec-CH-UA != "" itself guarantees HTTPS
	// even if an upstream proxy didn't forward X-Forwarded-Proto.
	chModel := strings.Trim(r.Header.Get("Sec-CH-UA-Model"), "\" \t")
	chPlatVer := strings.Trim(r.Header.Get("Sec-CH-UA-Platform-Version"), "\" \t")
	if camp.SmartCHRedirect &&
		r.Method == http.MethodGet &&
		chFlag == "" &&
		strings.TrimSpace(r.Header.Get("Sec-CH-UA")) != "" &&
		chModel == "" &&
		chPlatVer == "" {
		marker := "1"
		if origRef := strings.TrimSpace(r.Header.Get("Referer")); origRef != "" {
			marker = uuid.NewString()[:8]
			s.chRefMu.Lock()
			if len(s.chRefMap) > 5000 {
				for k, v := range s.chRefMap {
					if time.Since(v.CreatedAt) > 15*time.Second {
						delete(s.chRefMap, k)
					}
				}
			}
			s.chRefMap[marker] = chRefererEntry{Referer: origRef, CreatedAt: time.Now()}
			s.chRefMu.Unlock()
		}
		nextQ := r.URL.Query()
		nextQ.Set("_ch", marker)
		nextURL := r.URL.Path
		if nextURL == "" {
			nextURL = "/"
		}
		nextURL += "?" + nextQ.Encode()
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
		w.Header().Set("Accept-CH", acceptCHHeaderValue)
		w.Header().Set("Vary", "Sec-CH-UA, Sec-CH-UA-Model, Sec-CH-UA-Platform-Version, Sec-CH-UA-Form-Factors")
		http.Redirect(w, r, nextURL, http.StatusFound)
		return
	}

	clickCtx := r.Context()
	if chFlag != "" {
		clickCtx = engine.WithSmartCH(clickCtx)
	}
	res := s.engine.ProcessClick(clickCtx, r, camp, snap)
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow, noarchive")
	w.Header().Set("Accept-CH", acceptCHHeaderValue)

	// Execute routing result
	if res.Landing != nil && (res.SchemaType == "landings_offers" || res.ActionType == "local_whitepage") {
		hideOffer := res.ActionType == "js_preland"
		offerLink := ""
		if res.RedirectURL != "" {
			offerLink = fmt.Sprintf(
				"/lp-click?subid=%s&cid=%s&lid=%s&oid=%s&to=%s",
				url.QueryEscape(res.Click.ClickID),
				url.QueryEscape(res.Click.CampaignID),
				url.QueryEscape(res.Landing.ID),
				url.QueryEscape(res.Click.OfferID),
				url.QueryEscape(res.RedirectURL),
			)
		}
		lpToken := s.engine.RegisterLPTelemetryToken(res.Click, offerLink)
		if err := s.landings.ServeLocalLanding(w, res.Landing, res.Click, res.RedirectURL, lpToken, hideOffer, false); err == nil {
			return
		}
	}

	if res.RedirectURL != "" {
		if engine.IsJSChallengeAction(res.ActionType) {
			cfg := engine.ParseJSChallengeConfig(res.ActionType)
			token, noscriptURL := s.engine.CreateJSChallenge(res.Click, res.RedirectURL, cfg, snap, r.URL.Query())
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Referrer-Policy", "no-referrer")
			_, _ = w.Write([]byte(engine.RenderJSChallengeHTML(token, noscriptURL)))
			return
		}
		if res.ActionType == "meta_redirect" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprintf(w, `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=%s"></head><body></body></html>`, res.RedirectURL)
			return
		}
		http.Redirect(w, r, res.RedirectURL, http.StatusFound)
		return
	}

	if res.ActionType == "show_html" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(res.CustomHTML))
		return
	}

	if res.ActionType == "show_404" {
		http.NotFound(w, r)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleJSVerify(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	var payload engine.JSTelemetryPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false})
		return
	}
	res := s.engine.VerifyJSChallenge(payload)
	if !res.Passed || res.RedirectURL == "" {
		resp := map[string]any{"ok": false}
		if res.FailURL != "" {
			resp["failUrl"] = res.FailURL
			if res.FailIsFrame {
				resp["failFrame"] = true
			}
		}
		writeJSON(w, http.StatusOK, resp)
		return
	}
	resp := map[string]any{
		"ok":  true,
		"url": res.RedirectURL,
	}
	if res.FallbackURL != "" {
		resp["fallbackUrl"] = res.FallbackURL
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleJSFallbackPreland(w http.ResponseWriter, r *http.Request) {
	fbToken := chi.URLParam(r, "token")
	ent, lp := s.engine.ResolveVerifiedFallback(fbToken)
	if ent == nil || lp == nil {
		http.NotFound(w, r)
		return
	}
	if err := s.landings.ServeLocalLanding(w, lp, ent.Click, ent.RedirectURL, "", false, true); err != nil {
		http.NotFound(w, r)
	}
}

func (s *Server) handleLPTelemetry(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var payload engine.JSTelemetryPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false})
		return
	}
	passed, offerLink := s.engine.ApplyLPTelemetry(r.Context(), payload)
	if !passed {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false})
		return
	}
	resp := map[string]any{"ok": true}
	if offerLink != "" {
		resp["url"] = offerLink
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleClientAPIClick(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	camp, snap := s.engine.ResolveCampaign("", token, r.Host)
	if camp == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "campaign not found"})
		return
	}
	res := s.engine.ProcessClick(r.Context(), r, camp, snap)
	writeJSON(w, http.StatusOK, map[string]any{
		"subid":       res.Click.ClickID,
		"verdict":     res.Click.Verdict,
		"action":      res.ActionType,
		"redirectUrl": res.RedirectURL,
		"landingId":   res.Click.LandingID,
	})
}

func (s *Server) handleLPClick(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	subid := q.Get("subid")
	cid := q.Get("cid")
	lid := q.Get("lid")
	oid := q.Get("oid")
	target := q.Get("to")

	if subid != "" {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			_ = s.store.CH.Exec(ctx, `
				INSERT INTO traxio.lp_clicks (click_id, ts, campaign_id, landing_id, offer_id)
				VALUES (?, ?, ?, ?, ?)
			`, subid, time.Now().UTC(), cid, lid, oid)
			// Also mark lp_clicked = 1 on the click row so LP CTR works across Landings, Dashboard, and Reports
			_ = s.store.CH.Exec(ctx, `
				ALTER TABLE traxio.clicks UPDATE lp_clicked = 1 WHERE click_id = ?
			`, subid)
		}()
	}

	if target == "" {
		http.NotFound(w, r)
		return
	}
	http.Redirect(w, r, target, http.StatusFound)
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	ip := r.RemoteAddr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		ip = host
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		ip = strings.TrimSpace(strings.Split(xff, ",")[0])
	}

	// Brute-force protection (5 failed attempts / 5 min per IP)
	rateKey := "traxio:login_fail:" + ip
	if s.store.Redis != nil {
		if fails, err := s.store.Redis.Get(r.Context(), rateKey).Int(); err == nil && fails >= 5 {
			writeJSON(w, http.StatusTooManyRequests, map[string]string{
				"error": "Слишком много неудачных попыток входа. Повторите через 5 минут.",
			})
			return
		}
	}

	var body struct {
		Login    string `json:"login"`
		Password string `json:"password"`
		TotpCode string `json:"totpCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	var id, hash, role, totpSecret string
	var totpEnabled bool
	err := s.store.PG.QueryRow(r.Context(), `SELECT id, password_hash, role, totp_secret, totp_enabled FROM users WHERE login = $1`, body.Login).Scan(&id, &hash, &role, &totpSecret, &totpEnabled)
	if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(body.Password)) != nil {
		if s.store.Redis != nil {
			pipe := s.store.Redis.Pipeline()
			pipe.Incr(r.Context(), rateKey)
			pipe.Expire(r.Context(), rateKey, 5*time.Minute)
			_, _ = pipe.Exec(r.Context())
		}
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Неверный логин или пароль"})
		return
	}

	if totpEnabled {
		if strings.TrimSpace(body.TotpCode) == "" {
			writeJSON(w, http.StatusAccepted, map[string]any{"requires2fa": true})
			return
		}
		if !verifyTOTP(totpSecret, body.TotpCode) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Неверный код 2FA"})
			return
		}
	}

	if s.store.Redis != nil {
		_ = s.store.Redis.Del(r.Context(), rateKey).Err()
	}
	s.recordAudit(r.Context(), r, "login", "auth", "Успешный вход ("+body.Login+")")

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":   id,
		"login": body.Login,
		"role":  role,
		"exp":   time.Now().Add(7 * 24 * time.Hour).Unix(),
	})
	signed, err := token.SignedString([]byte(s.cfg.JWTSecret))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "token error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token": signed,
		"user":  map[string]string{"id": id, "login": body.Login, "role": role},
	})
}

func (s *Server) handleUpdateCredentials(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewLogin        string `json:"newLogin"`
		NewPassword     string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	if len(strings.TrimSpace(body.NewLogin)) < 3 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Логин должен быть не короче 3 символов"})
		return
	}
	if len(body.NewPassword) < 6 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Новый пароль должен быть не короче 6 символов"})
		return
	}

	var id, hash string
	err := s.store.PG.QueryRow(r.Context(), `SELECT id, password_hash FROM users WHERE role = 'admin' LIMIT 1`).Scan(&id, &hash)
	if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(body.CurrentPassword)) != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Текущий пароль указан неверно"})
		return
	}

	newHash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "hash error"})
		return
	}
	_, err = s.store.PG.Exec(r.Context(), `UPDATE users SET login = $1, password_hash = $2 WHERE id = $3`, strings.TrimSpace(body.NewLogin), string(newHash), id)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "login": strings.TrimSpace(body.NewLogin)})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Optional Admin IP Whitelist check
		var whitelist string
		_ = s.store.PG.QueryRow(r.Context(), `SELECT setting_value FROM system_settings WHERE setting_key='admin_ip_whitelist'`).Scan(&whitelist)
		if strings.TrimSpace(whitelist) != "" {
			clientIP := r.RemoteAddr
			if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
				clientIP = host
			}
			if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
				clientIP = strings.TrimSpace(strings.Split(xff, ",")[0])
			}
			allowed := clientIP == "127.0.0.1" || clientIP == "::1"
			for _, item := range strings.Split(whitelist, ",") {
				if strings.TrimSpace(item) == clientIP {
					allowed = true
					break
				}
			}
			if !allowed {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "Доступ к админке запрещён для IP " + clientIP})
				return
			}
		}

		auth := r.Header.Get("Authorization")
		tokenStr := strings.TrimPrefix(auth, "Bearer ")
		if tokenStr == "" || tokenStr == auth {
			tokenStr = r.URL.Query().Get("token")
		}
		if tokenStr == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			return
		}
		parsed, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
			return []byte(s.cfg.JWTSecret), nil
		})
		if err != nil || !parsed.Valid {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid token"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) localizeClick(ev *models.ClickEvent) {
	if ev == nil || s.engine == nil {
		return
	}
	geo := s.engine.GeoIndex()
	if geo == nil {
		return
	}
	ev.Region = geo.LocalizeRegion(ev.Country, ev.Region)
	ev.City = geo.LocalizeCity(ev.Country, ev.City)
}

func (s *Server) handleDashboard(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var entities []string
	if raw := strings.TrimSpace(q.Get("entities")); raw != "" {
		entities = strings.Split(raw, ",")
	}
	tzOffset, _ := strconv.Atoi(q.Get("tzOffset"))
	resp, err := s.analytics.GetDashboard(r.Context(), q.Get("campaignId"), q.Get("from"), q.Get("to"), tzOffset, entities, q.Get("granularity"))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if geo := s.engine.GeoIndex(); geo != nil {
		for i := range resp.RecentClicks {
			s.localizeClick(&resp.RecentClicks[i])
		}
		if rows, ok := resp.TopBlocks["regions"]; ok {
			for i := range rows {
				rows[i].Name = geo.LocalizeRegion("", rows[i].Name)
			}
		}
		if rows, ok := resp.TopBlocks["cities"]; ok {
			for i := range rows {
				rows[i].Name = geo.LocalizeCity("", rows[i].Name)
			}
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleReportQuery(w http.ResponseWriter, r *http.Request) {
	var body struct {
		G1       string                   `json:"g1"`
		G2       string                   `json:"g2"`
		G3       string                   `json:"g3"`
		From     string                   `json:"from"`
		To       string                   `json:"to"`
		TzOffset int                      `json:"tzOffset"`
		Filters  []analytics.ReportFilter `json:"filters"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	geo := s.engine.GeoIndex()
	if geo != nil {
		for i := range body.Filters {
			if body.Filters[i].Field == "Регион" {
				body.Filters[i].Aliases = geo.ExpandAliases("region", body.Filters[i].Value)
			} else if body.Filters[i].Field == "Город" {
				body.Filters[i].Aliases = geo.ExpandAliases("city", body.Filters[i].Value)
			}
		}
	}
	rows, ms, err := s.analytics.QueryReport(r.Context(), body.G1, body.G2, body.G3, body.From, body.To, body.TzOffset, body.Filters)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if geo != nil {
		activeGroups := make([]string, 0, 3)
		for _, g := range []string{body.G1, body.G2, body.G3} {
			if g != "" && g != "Нет" {
				activeGroups = append(activeGroups, g)
			}
		}
		hasGeoGroup := false
		for _, g := range activeGroups {
			if g == "Регион" || g == "Город" {
				hasGeoGroup = true
				break
			}
		}
		if hasGeoGroup {
			for i := range rows {
				parts := strings.Split(rows[i].Group, " → ")
				if len(parts) == len(activeGroups) {
					for j, g := range activeGroups {
						if g == "Регион" {
							parts[j] = geo.LocalizeRegion("", parts[j])
						} else if g == "Город" {
							parts[j] = geo.LocalizeCity("", parts[j])
						}
					}
					rows[i].Group = strings.Join(parts, " → ")
				}
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"rows": rows, "queryMs": ms})
}

func (s *Server) handleLogs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	if offset < 0 {
		offset = 0
	}
	var logFilters []analytics.ReportFilter
	if rawFilters := strings.TrimSpace(q.Get("filters")); rawFilters != "" {
		if err := json.Unmarshal([]byte(rawFilters), &logFilters); err == nil && len(logFilters) > 0 {
			geo := s.engine.GeoIndex()
			if geo != nil {
				for i := range logFilters {
					switch logFilters[i].Field {
					case "Регион":
						logFilters[i].Aliases = geo.ExpandAliases("region", logFilters[i].Value)
					case "Город":
						logFilters[i].Aliases = geo.ExpandAliases("city", logFilters[i].Value)
					}
				}
			}
		}
	}

	logs, total, err := s.analytics.GetLogsPaged(
		r.Context(),
		q.Get("campaignId"),
		q.Get("verdict"),
		q.Get("search"),
		q.Get("from"),
		q.Get("to"),
		logFilters,
		limit,
		offset,
	)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	for i := range logs {
		s.localizeClick(&logs[i])
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": logs,
		"total": total,
	})
}

func (s *Server) handleLogsSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	ch := s.engine.SubscribeLogs()
	defer s.engine.UnsubscribeLogs(ch)

	keepalive := time.NewTicker(20 * time.Second)
	defer keepalive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case ev := <-ch:
			s.localizeClick(&ev)
			if loc, _, _, _ := s.analytics.GetSystemTimezone(r.Context()); loc != nil {
				ev.TimeStr = ev.Timestamp.In(loc).Format("15:04:05")
			}
			data, _ := json.Marshal(ev)
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
		case <-keepalive.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
