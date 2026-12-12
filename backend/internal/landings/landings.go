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

func (m *Manager) ServeLocalLanding(w http.ResponseWriter, landing *models.Landing, click models.ClickEvent, offerURL string) error {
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

	// Inject lightweight JS client-side fingerprint (#2) + Honeypot link (#6)
	inject := fmt.Sprintf(`<a href="/hp/%s" style="position:absolute;left:-9999px;opacity:0;pointer-events:none" tabindex="-1" aria-hidden="true">.</a><script>(function(){try{var w=!!navigator.webdriver;var tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';if(w){fetch('/api/fp?subid=%s&wd=1&tz='+encodeURIComponent(tz),{keepalive:true});}}catch(e){}})();</script>`, click.ClickID, click.ClickID)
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
