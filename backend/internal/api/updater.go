package api

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// AppVersion is injected at build time via -ldflags="-X traxio/internal/api.AppVersion=v1.0.0"
var AppVersion = "v1.0.38"

var safeUpdateTagRe = regexp.MustCompile(`^[a-zA-Z0-9._/\-]{1,64}$`)

const DefaultUpdateRepoURL = "https://github.com/john-mavlonov/traxio"

type ReleaseInfo struct {
	TagName     string `json:"tagName"`
	Name        string `json:"name"`
	Body        string `json:"body"`
	PublishedAt string `json:"publishedAt"`
	HTMLURL     string `json:"htmlUrl"`
	Prerelease  bool   `json:"prerelease"`
}

type UpdateCache struct {
	mu              sync.RWMutex
	releases        []ReleaseInfo
	latestVersion   string
	updateAvailable bool
	lastCheckedAt   time.Time
	lastError       string
}

func (s *Server) StartUpdateChecker(ctx context.Context) {
	go func() {
		// Initial check shortly after startup
		select {
		case <-ctx.Done():
			return
		case <-time.After(8 * time.Second):
		}

		for {
			_, autoCheck, intervalMin, _ := s.loadUpdateConfig(ctx)
			if autoCheck {
				s.refreshUpdates(ctx)
			}
			if intervalMin < 1 {
				intervalMin = 10
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Duration(intervalMin) * time.Minute):
			}
		}
	}()
}

func (s *Server) loadUpdateConfig(ctx context.Context) (repoURL string, autoCheck bool, intervalMin int, token string) {
	repoURL = DefaultUpdateRepoURL
	autoCheck = true
	intervalMin = 10
	token = ""

	rows, err := s.store.PG.Query(ctx, `
		SELECT setting_key, setting_value FROM system_settings
		WHERE setting_key IN ('update_repo_url', 'update_auto_check', 'update_check_interval_min', 'update_github_token')
	`)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			continue
		}
		switch k {
		case "update_repo_url":
			if strings.TrimSpace(v) != "" {
				repoURL = strings.TrimSpace(v)
			}
		case "update_auto_check":
			autoCheck = strings.ToLower(strings.TrimSpace(v)) != "false"
		case "update_check_interval_min":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 1 {
				intervalMin = n
			}
		case "update_github_token":
			token = strings.TrimSpace(v)
		}
	}
	if token == "" {
		token = strings.TrimSpace(os.Getenv("GITHUB_TOKEN"))
	}
	return
}

func buildReleasesAPIURL(repoURL string) string {
	u := strings.TrimSpace(repoURL)
	if u == "" {
		u = DefaultUpdateRepoURL
	}
	// If user provided a custom JSON endpoint directly
	if strings.HasSuffix(strings.ToLower(u), ".json") || strings.Contains(u, "api.github.com/repos/") {
		return u
	}
	// Convert https://github.com/owner/repo(.git) -> GitHub Releases API
	u = strings.TrimSuffix(u, "/")
	u = strings.TrimSuffix(u, ".git")
	u = strings.TrimPrefix(u, "https://github.com/")
	u = strings.TrimPrefix(u, "http://github.com/")
	parts := strings.Split(u, "/")
	if len(parts) >= 2 {
		return fmt.Sprintf("https://api.github.com/repos/%s/%s/releases?per_page=15", parts[0], parts[1])
	}
	return fmt.Sprintf("https://api.github.com/repos/john-mavlonov/traxio/releases?per_page=15")
}

func parseSemverParts(v string) [3]int {
	clean := strings.TrimPrefix(strings.TrimSpace(v), "v")
	if idx := strings.IndexAny(clean, "-+"); idx >= 0 {
		clean = clean[:idx]
	}
	parts := strings.Split(clean, ".")
	var out [3]int
	for i := 0; i < 3 && i < len(parts); i++ {
		n, _ := strconv.Atoi(parts[i])
		out[i] = n
	}
	return out
}

func isNewerVersion(latest, current string) bool {
	if latest == "" {
		return false
	}
	a := parseSemverParts(latest)
	b := parseSemverParts(current)
	for i := 0; i < 3; i++ {
		if a[i] != b[i] {
			return a[i] > b[i]
		}
	}
	return false
}

var (
	reHTMLBr   = regexp.MustCompile(`(?i)<br\s*/?>`)
	reHTMLP    = regexp.MustCompile(`(?i)</p>\s*<p[^>]*>`)
	reHTMLTags = regexp.MustCompile(`<[^>]+>`)
)

func cleanAtomHTML(raw string) string {
	s := reHTMLP.ReplaceAllString(raw, "\n\n")
	s = reHTMLBr.ReplaceAllString(s, "\n")
	s = reHTMLTags.ReplaceAllString(s, "")
	s = html.UnescapeString(s)
	lines := strings.Split(s, "\n")
	out := make([]string, 0, len(lines))
	for _, ln := range lines {
		t := strings.TrimSpace(ln)
		if t != "" {
			out = append(out, t)
		}
	}
	return strings.Join(out, "\n")
}

// fetchGitHubTagsAtom fetches https://github.com/<owner>/<repo>/tags.atom in a single request
// with ZERO GitHub REST API rate limit (avoids HTTP 403 rate limit exceeded).
func fetchGitHubTagsAtom(ctx context.Context, repoURL string) ([]ReleaseInfo, error) {
	u := strings.TrimSpace(repoURL)
	if u == "" {
		u = DefaultUpdateRepoURL
	}
	u = strings.TrimSuffix(strings.TrimSuffix(u, "/"), ".git")
	if !strings.HasPrefix(u, "https://github.com/") && !strings.HasPrefix(u, "http://github.com/") {
		return nil, fmt.Errorf("not a github.com URL")
	}
	atomURL := fmt.Sprintf("%s/tags.atom?_ts=%d", u, time.Now().Unix())
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, atomURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "TRAXIO-Updater/"+AppVersion)
	req.Header.Set("Accept", "application/atom+xml, application/xml, text/xml")
	req.Header.Set("Cache-Control", "no-cache")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("atom HTTP %d", resp.StatusCode)
	}

	var feed struct {
		Entries []struct {
			ID      string `xml:"id"`
			Updated string `xml:"updated"`
			Title   string `xml:"title"`
			Link    struct {
				Href string `xml:"href,attr"`
			} `xml:"link"`
			Content string `xml:"content"`
		} `xml:"entry"`
	}
	if err := xml.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&feed); err != nil {
		return nil, err
	}

	out := make([]ReleaseInfo, 0, len(feed.Entries))
	for _, e := range feed.Entries {
		tag := ""
		if idx := strings.LastIndex(e.Link.Href, "/tag/"); idx >= 0 {
			tag = strings.TrimSpace(e.Link.Href[idx+5:])
		}
		if tag == "" {
			if idx := strings.LastIndex(e.ID, "/"); idx >= 0 {
				tag = strings.TrimSpace(e.ID[idx+1:])
			}
		}
		if tag == "" {
			continue
		}
		body := cleanAtomHTML(e.Content)
		if body == "" {
			body = strings.TrimSpace(e.Title)
		}
		if body == "" {
			body = "Тег " + tag + " в репозитории GitHub."
		}
		name := strings.TrimSpace(e.Title)
		if name == "" || name == tag {
			name = "TRAXIO " + tag
		}
		href := e.Link.Href
		if href == "" {
			href = u + "/releases/tag/" + tag
		}
		out = append(out, ReleaseInfo{
			TagName:     tag,
			Name:        name,
			Body:        body,
			PublishedAt: strings.TrimSpace(e.Updated),
			HTMLURL:     href,
		})
	}
	return out, nil
}

func (s *Server) refreshUpdates(ctx context.Context) {
	repoURL, _, _, token := s.loadUpdateConfig(ctx)
	apiURL := buildReleasesAPIURL(repoURL)

	reqCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()

	// For public GitHub repos without a token, use tags.atom first (1 request, 0 rate limit, full tag changelogs).
	if token == "" && !strings.HasSuffix(strings.ToLower(strings.TrimSpace(repoURL)), ".json") {
		if atomReleases, err := fetchGitHubTagsAtom(reqCtx, repoURL); err == nil && len(atomReleases) > 0 {
			latest := AppVersion
			for _, r := range atomReleases {
				if !r.Prerelease && r.TagName != "" {
					latest = r.TagName
					break
				}
			}
			s.updateCache.mu.Lock()
			s.updateCache.releases = atomReleases
			s.updateCache.latestVersion = latest
			s.updateCache.updateAvailable = isNewerVersion(latest, AppVersion)
			s.updateCache.lastCheckedAt = time.Now().UTC()
			s.updateCache.lastError = ""
			s.updateCache.mu.Unlock()
			return
		}
	}

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, apiURL, nil)
	if err != nil {
		s.updateCache.mu.Lock()
		s.updateCache.lastError = err.Error()
		s.updateCache.lastCheckedAt = time.Now().UTC()
		s.updateCache.mu.Unlock()
		return
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "TRAXIO-Updater/"+AppVersion)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		s.updateCache.mu.Lock()
		s.updateCache.lastError = "Не удалось подключиться к серверу обновлений: " + err.Error()
		s.updateCache.lastCheckedAt = time.Now().UTC()
		s.updateCache.mu.Unlock()
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		s.updateCache.mu.Lock()
		s.updateCache.releases = []ReleaseInfo{}
		s.updateCache.latestVersion = AppVersion
		s.updateCache.updateAvailable = false
		s.updateCache.lastError = "Репозиторий или релизы не найдены (если репо приватный — укажите GitHub Token)"
		s.updateCache.lastCheckedAt = time.Now().UTC()
		s.updateCache.mu.Unlock()
		return
	}
	if resp.StatusCode != http.StatusOK {
		s.updateCache.mu.Lock()
		s.updateCache.lastError = fmt.Sprintf("Ошибка ответа сервера обновлений (HTTP %d)", resp.StatusCode)
		s.updateCache.lastCheckedAt = time.Now().UTC()
		s.updateCache.mu.Unlock()
		return
	}

	var ghReleases []struct {
		TagName     string `json:"tag_name"`
		Name        string `json:"name"`
		Body        string `json:"body"`
		PublishedAt string `json:"published_at"`
		HTMLURL     string `json:"html_url"`
		Prerelease  bool   `json:"prerelease"`
		Draft       bool   `json:"draft"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&ghReleases); err != nil {
		s.updateCache.mu.Lock()
		s.updateCache.lastError = "Некорректный формат ответа релизов"
		s.updateCache.lastCheckedAt = time.Now().UTC()
		s.updateCache.mu.Unlock()
		return
	}

	out := make([]ReleaseInfo, 0, len(ghReleases))
	for _, r := range ghReleases {
		if r.Draft {
			continue
		}
		name := strings.TrimSpace(r.Name)
		if name == "" {
			name = r.TagName
		}
		out = append(out, ReleaseInfo{
			TagName:     r.TagName,
			Name:        name,
			Body:        r.Body,
			PublishedAt: r.PublishedAt,
			HTMLURL:     r.HTMLURL,
			Prerelease:  r.Prerelease,
		})
	}

	// Fallback to GitHub /tags if /releases is empty — fetch real annotated tag / commit message & date
	if len(out) == 0 && strings.Contains(apiURL, "/releases") {
		apiBase := strings.Split(apiURL, "/releases")[0]
		tagsURL := apiBase + "/tags?per_page=10"
		if tReq, err := http.NewRequestWithContext(reqCtx, http.MethodGet, tagsURL, nil); err == nil {
			tReq.Header.Set("Accept", "application/vnd.github+json")
			tReq.Header.Set("User-Agent", "TRAXIO-Updater/"+AppVersion)
			if token != "" {
				tReq.Header.Set("Authorization", "Bearer "+token)
			}
			if tResp, err := http.DefaultClient.Do(tReq); err == nil {
				if tResp.StatusCode == http.StatusOK {
					var ghTags []struct {
						Name   string `json:"name"`
						Commit struct {
							SHA string `json:"sha"`
						} `json:"commit"`
					}
					if json.NewDecoder(io.LimitReader(tResp.Body, 1<<20)).Decode(&ghTags) == nil {
						repoClean := strings.TrimSuffix(strings.TrimSuffix(strings.TrimSpace(repoURL), "/"), ".git")
						for _, t := range ghTags {
							if strings.TrimSpace(t.Name) == "" {
								continue
							}
							body, pubAt := fetchGitHubTagDetails(reqCtx, apiBase, t.Name, t.Commit.SHA, token)
							if body == "" {
								body = "Тег " + t.Name + " в репозитории GitHub."
							}
							out = append(out, ReleaseInfo{
								TagName:     t.Name,
								Name:        "TRAXIO " + t.Name,
								Body:        body,
								PublishedAt: pubAt,
								HTMLURL:     repoClean + "/releases/tag/" + t.Name,
							})
						}
					}
				}
				tResp.Body.Close()
			}
		}
	}

	latest := AppVersion
	for _, r := range out {
		if !r.Prerelease && r.TagName != "" {
			latest = r.TagName
			break
		}
	}
	if latest == AppVersion && len(out) > 0 {
		latest = out[0].TagName
	}

	s.updateCache.mu.Lock()
	s.updateCache.releases = out
	s.updateCache.latestVersion = latest
	s.updateCache.updateAvailable = isNewerVersion(latest, AppVersion)
	s.updateCache.lastCheckedAt = time.Now().UTC()
	s.updateCache.lastError = ""
	s.updateCache.mu.Unlock()
}

func (s *Server) handleGetUpdateStatus(w http.ResponseWriter, r *http.Request) {
	repoURL, autoCheck, intervalMin, token := s.loadUpdateConfig(r.Context())

	s.updateCache.mu.RLock()
	releases := s.updateCache.releases
	latest := s.updateCache.latestVersion
	avail := s.updateCache.updateAvailable
	checkedAt := s.updateCache.lastCheckedAt
	lastErr := s.updateCache.lastError
	s.updateCache.mu.RUnlock()

	if releases == nil {
		releases = []ReleaseInfo{}
	}
	if latest == "" {
		latest = AppVersion
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"currentVersion":  AppVersion,
		"latestVersion":   latest,
		"updateAvailable": avail,
		"repoUrl":         repoURL,
		"autoCheck":       autoCheck,
		"intervalMin":     intervalMin,
		"hasToken":        token != "",
		"lastCheckedAt":   checkedAt,
		"lastError":       lastErr,
		"webhookEnabled":  strings.TrimSpace(os.Getenv("UPDATER_WEBHOOK_URL")) != "",
		"releases":        releases,
	})
}

func (s *Server) handleCheckUpdatesNow(w http.ResponseWriter, r *http.Request) {
	s.refreshUpdates(r.Context())
	s.handleGetUpdateStatus(w, r)
}

func (s *Server) handleSaveUpdateConfig(w http.ResponseWriter, r *http.Request) {
	var body struct {
		RepoURL     string `json:"repoUrl"`
		AutoCheck   bool   `json:"autoCheck"`
		IntervalMin int    `json:"intervalMin"`
		GitHubToken string `json:"githubToken"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	repo := strings.TrimSpace(body.RepoURL)
	if repo == "" {
		repo = DefaultUpdateRepoURL
	}
	if body.IntervalMin < 1 {
		body.IntervalMin = 10
	}
	autoVal := "false"
	if body.AutoCheck {
		autoVal = "true"
	}

	pairs := map[string]string{
		"update_repo_url":           repo,
		"update_auto_check":         autoVal,
		"update_check_interval_min": strconv.Itoa(body.IntervalMin),
	}
	// Only overwrite token if explicitly provided (non-empty or "__clear__")
	if body.GitHubToken == "__clear__" {
		pairs["update_github_token"] = ""
	} else if strings.TrimSpace(body.GitHubToken) != "" {
		pairs["update_github_token"] = strings.TrimSpace(body.GitHubToken)
	}

	for k, v := range pairs {
		_, _ = s.store.PG.Exec(r.Context(), `
			INSERT INTO system_settings (setting_key, setting_value, updated_at)
			VALUES ($1, $2, now())
			ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = now()
		`, k, v)
	}
	s.recordAudit(r.Context(), r, "update_config", "updater", repo)
	s.refreshUpdates(r.Context())
	s.handleGetUpdateStatus(w, r)
}

func (s *Server) handleApplyUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Tag    string `json:"tag"`
		Action string `json:"action"` // update | rollback
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Tag) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите целевую версию (тег)"})
		return
	}
	tag := strings.TrimSpace(body.Tag)
	if !safeUpdateTagRe.MatchString(tag) || strings.Contains(tag, "..") || strings.HasPrefix(tag, "-") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите корректный тег или ветку (например: v1.0.30 или dev)"})
		return
	}
	action := body.Action
	if action != "rollback" {
		action = "update"
	}

	cmd := fmt.Sprintf("sudo traxio %s %s", action, tag)
	webhookURL := strings.TrimSpace(os.Getenv("UPDATER_WEBHOOK_URL"))
	if webhookURL == "" {
		s.recordAudit(r.Context(), r, "updater_"+action+"_cmd", tag, "Выдана команда ручного обновления")
		writeJSON(w, http.StatusOK, map[string]any{
			"triggered": false,
			"command":   cmd,
			"message":   "Авто-агент обновления не подключён. Выполните команду на сервере:",
		})
		return
	}

	payload, _ := json.Marshal(map[string]string{
		"action": action,
		"tag":    tag,
	})
	req, _ := http.NewRequestWithContext(r.Context(), http.MethodPost, webhookURL, bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	if sec := strings.TrimSpace(os.Getenv("UPDATER_SECRET")); sec != "" {
		req.Header.Set("X-Traxio-Updater-Secret", sec)
	}
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":   fmt.Sprintf("Не удалось связаться с updater-агентом (%v). Переустановите агент: sudo traxio install-agent", err),
			"command": cmd,
		})
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusConflict {
		writeJSON(w, http.StatusConflict, map[string]any{
			"error":   "Обновление уже выполняется на сервере. Дождитесь завершения текущего процесса.",
			"command": cmd,
		})
		return
	}
	if resp.StatusCode >= 400 {
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":   fmt.Sprintf("Updater-агент вернул HTTP %d. Переустановите агент: sudo traxio install-agent", resp.StatusCode),
			"command": cmd,
		})
		return
	}

	s.recordAudit(r.Context(), r, "updater_"+action, tag, "Запущено через updater-агент")
	writeJSON(w, http.StatusOK, map[string]any{
		"triggered": true,
		"command":   cmd,
		"message":   fmt.Sprintf("Запущен процесс %s до %s. Ниже отображается живой лог обновления.", action, tag),
	})
}

func (s *Server) handleGetUpdaterAgentStatus(w http.ResponseWriter, r *http.Request) {
	webhookURL := strings.TrimSpace(os.Getenv("UPDATER_WEBHOOK_URL"))
	if webhookURL == "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"configured":   false,
			"online":       false,
			"connected":    false,
			"running":      false,
			"logs":         []string{},
			"errorMessage": nil,
		})
		return
	}
	statusURL := strings.TrimSuffix(webhookURL, "/apply")
	statusURL = strings.TrimRight(statusURL, "/") + "/status"

	req, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, statusURL, nil)
	if sec := strings.TrimSpace(os.Getenv("UPDATER_SECRET")); sec != "" {
		req.Header.Set("X-Traxio-Updater-Secret", sec)
	}
	resp, err := (&http.Client{Timeout: 4 * time.Second}).Do(req)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"configured":   true,
			"online":       false,
			"connected":    false,
			"running":      false,
			"errorMessage": fmt.Sprintf("Агент обновлений недоступен (%v). Выполните на VPS: sudo traxio install-agent", err),
			"logs":         []string{},
		})
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		writeJSON(w, http.StatusOK, map[string]any{
			"configured":   true,
			"online":       false,
			"connected":    false,
			"running":      false,
			"errorMessage": fmt.Sprintf("Агент вернул HTTP %d. Переустановите агент: sudo traxio install-agent", resp.StatusCode),
			"logs":         []string{},
		})
		return
	}

	var agentData map[string]any
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&agentData); err != nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"configured":   true,
			"online":       false,
			"connected":    false,
			"running":      false,
			"errorMessage": "Некорректный ответ агента обновлений",
			"logs":         []string{},
		})
		return
	}
	agentData["configured"] = true
	agentData["online"] = true
	agentData["connected"] = true
	agentData["errorMessage"] = nil
	writeJSON(w, http.StatusOK, agentData)
}

func fetchGitHubTagDetails(ctx context.Context, apiBase, tagName, commitSHA, token string) (string, string) {
	doGet := func(u string) ([]byte, bool) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, false
		}
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "TRAXIO-Updater/"+AppVersion)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return nil, false
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, false
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
		return b, err == nil
	}

	// 1. Try annotated tag object first (/git/ref/tags/<tag> -> /git/tags/<sha>)
	if raw, ok := doGet(apiBase + "/git/ref/tags/" + tagName); ok {
		var ref struct {
			Object struct {
				Type string `json:"type"`
				SHA  string `json:"sha"`
			} `json:"object"`
		}
		if json.Unmarshal(raw, &ref) == nil && ref.Object.Type == "tag" && ref.Object.SHA != "" {
			if tagRaw, ok := doGet(apiBase + "/git/tags/" + ref.Object.SHA); ok {
				var tagObj struct {
					Message string `json:"message"`
					Tagger  struct {
						Date string `json:"date"`
					} `json:"tagger"`
				}
				if json.Unmarshal(tagRaw, &tagObj) == nil && strings.TrimSpace(tagObj.Message) != "" {
					return strings.TrimSpace(tagObj.Message), tagObj.Tagger.Date
				}
			}
		}
	}

	// 2. Fallback to commit message & date
	if commitSHA != "" {
		if cRaw, ok := doGet(apiBase + "/commits/" + commitSHA); ok {
			var cObj struct {
				Commit struct {
					Message string `json:"message"`
					Author  struct {
						Date string `json:"date"`
					} `json:"author"`
				} `json:"commit"`
			}
			if json.Unmarshal(cRaw, &cObj) == nil {
				return strings.TrimSpace(cObj.Commit.Message), cObj.Commit.Author.Date
			}
		}
	}
	return "", ""
}
