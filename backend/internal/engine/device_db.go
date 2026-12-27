package engine

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/csv"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
)

const googlePlayDevicesURL = "https://storage.googleapis.com/play_public/supported_devices.csv"

type DeviceOption struct {
	Value    string `json:"value"`
	Label    string `json:"label"`
	Sublabel string `json:"sublabel,omitempty"`
}

type deviceSearchEntry struct {
	label     string
	labelLow  string
	skus      string // space-joined lowercase SKU codes for searching by SM-A065F, 2311DRK48G, etc.
	sampleSKU string
}

// DeviceModelDB holds the official Google Play Supported Devices catalog (~40,000+ Android models)
// in RAM for instant O(1) SKU -> Marketing Name resolution (e.g. SM-A065F -> Samsung Galaxy A06).
type DeviceModelDB struct {
	mu          sync.RWMutex
	models      map[string]string
	searchIndex []deviceSearchEntry
	filePath    string
	lastUpdated time.Time
}

var (
	globalDeviceDBMu sync.RWMutex
	globalDeviceDB   *DeviceModelDB
)

func SetGlobalDeviceDB(db *DeviceModelDB) {
	globalDeviceDBMu.Lock()
	globalDeviceDB = db
	globalDeviceDBMu.Unlock()
}

func LookupGlobalDeviceModel(code string) string {
	globalDeviceDBMu.RLock()
	db := globalDeviceDB
	globalDeviceDBMu.RUnlock()
	if db == nil {
		return ""
	}
	return db.Lookup(code)
}

func NewDeviceModelDB(geoipDir string) *DeviceModelDB {
	if geoipDir == "" {
		geoipDir = "./geoip"
	}
	_ = os.MkdirAll(geoipDir, 0o755)
	db := &DeviceModelDB{
		models:   make(map[string]string, 42000),
		filePath: filepath.Join(geoipDir, "supported_devices.csv"),
	}
	SetGlobalDeviceDB(db)

	if info, err := os.Stat(db.filePath); err == nil && info.Size() > 50_000 {
		if n, err := db.loadFromFile(db.filePath); err == nil && n > 0 {
			db.mu.Lock()
			db.lastUpdated = info.ModTime().UTC()
			db.mu.Unlock()
			log.Printf("DeviceModelDB loaded from disk: %d Android models", n)
		}
	}

	// Background initial download (if missing) + monthly auto-refresh
	go db.backgroundLoop()
	return db
}

func (d *DeviceModelDB) backgroundLoop() {
	if d.Count() == 0 {
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		if n, err := d.Refresh(ctx); err != nil {
			log.Printf("DeviceModelDB initial download failed: %v", err)
		} else {
			log.Printf("DeviceModelDB initial download complete: %d models", n)
		}
		cancel()
	}

	ticker := time.NewTicker(24 * time.Hour)
	defer ticker.Stop()
	const maxAge = 30 * 24 * time.Hour
	for range ticker.C {
		info, err := os.Stat(d.filePath)
		if err != nil || time.Since(info.ModTime()) > maxAge {
			ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
			if n, err := d.Refresh(ctx); err != nil {
				log.Printf("DeviceModelDB monthly refresh failed: %v", err)
			} else {
				log.Printf("DeviceModelDB monthly refresh complete: %d models", n)
			}
			cancel()
		}
	}
}

func (d *DeviceModelDB) Count() int {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return len(d.models)
}

func (d *DeviceModelDB) Status() (count int, lastUpdated time.Time) {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return len(d.models), d.lastUpdated
}

func (d *DeviceModelDB) Lookup(rawCode string) string {
	key := strings.ToLower(strings.TrimSpace(rawCode))
	if key == "" {
		return ""
	}
	d.mu.RLock()
	defer d.mu.RUnlock()
	if name, ok := d.models[key]; ok {
		return name
	}
	// Try stripping leading brand word (e.g. "Samsung SM-A065F" -> "sm-a065f")
	if idx := strings.IndexByte(key, ' '); idx > 0 {
		tail := strings.TrimSpace(key[idx+1:])
		if name, ok := d.models[tail]; ok {
			return name
		}
	}
	return ""
}

func (d *DeviceModelDB) Refresh(ctx context.Context) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, googlePlayDevicesURL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", "TRAXIO-DeviceDB/1.0")
	client := &http.Client{Timeout: 40 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("HTTP %d from Google Play devices CSV", resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 25<<20))
	if err != nil {
		return 0, err
	}
	if len(raw) < 50_000 {
		return 0, fmt.Errorf("unexpectedly small devices CSV (%d bytes)", len(raw))
	}

	parsed, err := parseGooglePlayCSV(raw)
	if err != nil {
		return 0, err
	}
	if len(parsed) < 1000 {
		return 0, fmt.Errorf("too few models parsed (%d)", len(parsed))
	}

	tmp := d.filePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err == nil {
		_ = os.Rename(tmp, d.filePath)
	}

	d.mu.Lock()
	d.models = parsed
	d.searchIndex = buildDeviceSearchIndex(parsed)
	d.lastUpdated = time.Now().UTC()
	d.mu.Unlock()
	return len(parsed), nil
}

func (d *DeviceModelDB) loadFromFile(path string) (int, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	parsed, err := parseGooglePlayCSV(raw)
	if err != nil {
		return 0, err
	}
	d.mu.Lock()
	d.models = parsed
	d.searchIndex = buildDeviceSearchIndex(parsed)
	d.mu.Unlock()
	return len(parsed), nil
}

var builtinNonAndroidModels = []DeviceOption{
	{Value: "iPhone", Label: "iPhone", Sublabel: "Apple iOS"},
	{Value: "iPad", Label: "iPad", Sublabel: "Apple iPadOS"},
	{Value: "Mac", Label: "Mac", Sublabel: "Apple macOS"},
	{Value: "Windows PC", Label: "Windows PC", Sublabel: "Desktop"},
	{Value: "Linux PC", Label: "Linux PC", Sublabel: "Desktop"},
	{Value: "Chromebook", Label: "Chromebook", Sublabel: "ChromeOS"},
}

func buildDeviceSearchIndex(models map[string]string) []deviceSearchEntry {
	byLabel := make(map[string][]string, len(models)/2)
	for sku, label := range models {
		if label == "" {
			continue
		}
		byLabel[label] = append(byLabel[label], sku)
	}
	idx := make([]deviceSearchEntry, 0, len(byLabel))
	for label, skus := range byLabel {
		sort.Strings(skus)
		sample := ""
		if len(skus) > 0 {
			sample = strings.ToUpper(skus[0])
		}
		idx = append(idx, deviceSearchEntry{
			label:     label,
			labelLow:  strings.ToLower(label),
			skus:      strings.Join(skus, " "),
			sampleSKU: sample,
		})
	}
	sort.Slice(idx, func(i, j int) bool {
		return idx[i].labelLow < idx[j].labelLow
	})
	return idx
}

// Search finds matching device models by marketing name OR factory SKU code (e.g. "Galaxy A06" or "SM-A065F").
func (d *DeviceModelDB) Search(query string, limit int) []DeviceOption {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	q := strings.ToLower(strings.TrimSpace(query))
	out := make([]DeviceOption, 0, limit)
	seen := make(map[string]struct{}, limit)

	// Include Apple / PC essentials first if they match
	for _, b := range builtinNonAndroidModels {
		if q == "" || strings.Contains(strings.ToLower(b.Label), q) || strings.Contains(strings.ToLower(b.Sublabel), q) {
			out = append(out, b)
			seen[strings.ToLower(b.Value)] = struct{}{}
		}
	}

	d.mu.RLock()
	idx := d.searchIndex
	d.mu.RUnlock()

	if q == "" {
		// Return popular brands/models sample when query is empty
		for _, ent := range idx {
			if len(out) >= limit {
				break
			}
			if _, ok := seen[ent.labelLow]; ok {
				continue
			}
			seen[ent.labelLow] = struct{}{}
			out = append(out, DeviceOption{
				Value:    ent.label,
				Label:    ent.label,
				Sublabel: ent.sampleSKU,
			})
		}
		return out
	}

	// Pass 1: prefix matches on marketing name
	for _, ent := range idx {
		if len(out) >= limit {
			return out
		}
		if strings.HasPrefix(ent.labelLow, q) {
			if _, ok := seen[ent.labelLow]; ok {
				continue
			}
			seen[ent.labelLow] = struct{}{}
			out = append(out, DeviceOption{
				Value:    ent.label,
				Label:    ent.label,
				Sublabel: ent.sampleSKU,
			})
		}
	}
	// Pass 2: substring matches on marketing name OR factory SKU code
	for _, ent := range idx {
		if len(out) >= limit {
			return out
		}
		if strings.Contains(ent.labelLow, q) || strings.Contains(ent.skus, q) {
			if _, ok := seen[ent.labelLow]; ok {
				continue
			}
			seen[ent.labelLow] = struct{}{}
			out = append(out, DeviceOption{
				Value:    ent.label,
				Label:    ent.label,
				Sublabel: ent.sampleSKU,
			})
		}
	}
	return out
}

// decodeUTF16LEIfNeeded converts Google Play's UTF-16LE (BOM 0xFF 0xFE) CSV into UTF-8.
func decodeUTF16LEIfNeeded(raw []byte) []byte {
	if len(raw) >= 2 && raw[0] == 0xFF && raw[1] == 0xFE {
		data := raw[2:]
		n := len(data) / 2
		u16 := make([]uint16, n)
		for i := 0; i < n; i++ {
			u16[i] = binary.LittleEndian.Uint16(data[i*2 : i*2+2])
		}
		runes := utf16.Decode(u16)
		return []byte(string(runes))
	}
	// Strip UTF-8 BOM if present
	return bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})
}

func formatMarketingModel(brand, marketing, model string) string {
	b := cleanBrandCase(strings.TrimSpace(brand))
	m := strings.TrimSpace(marketing)
	if m == "" {
		m = strings.TrimSpace(model)
	}
	if m == "" {
		return ""
	}
	// Clean escaped quotes or weird whitespace
	m = strings.ReplaceAll(m, `\`, "")
	m = strings.Join(strings.Fields(m), " ")

	// If marketing name already contains brand (e.g. "POCO X6 Pro", "Redmi Note 13", "Infinix HOT 50", "HONOR 200 Lite")
	ml := strings.ToLower(m)
	bl := strings.ToLower(b)
	if b == "" || strings.HasPrefix(ml, bl) ||
		strings.HasPrefix(ml, "poco ") ||
		strings.HasPrefix(ml, "redmi ") ||
		strings.HasPrefix(ml, "iphone") ||
		strings.HasPrefix(ml, "pixel ") {
		if strings.HasPrefix(ml, "pixel ") && bl == "google" {
			return "Google " + m
		}
		return cleanBrandCase(m)
	}
	return b + " " + m
}

func cleanBrandCase(s string) string {
	low := strings.ToLower(strings.TrimSpace(s))
	switch low {
	case "samsung":
		return "Samsung"
	case "xiaomi":
		return "Xiaomi"
	case "redmi":
		return "Redmi"
	case "poco":
		return "POCO"
	case "honor":
		return "Honor"
	case "huawei":
		return "Huawei"
	case "oppo":
		return "OPPO"
	case "vivo":
		return "Vivo"
	case "realme":
		return "Realme"
	case "oneplus":
		return "OnePlus"
	case "google":
		return "Google"
	case "motorola":
		return "Motorola"
	case "infinix":
		return "Infinix"
	case "tecno":
		return "Tecno"
	case "itel":
		return "itel"
	case "nokia":
		return "Nokia"
	case "sony":
		return "Sony"
	case "asus":
		return "ASUS"
	case "lenovo":
		return "Lenovo"
	case "zte":
		return "ZTE"
	case "nothing":
		return "Nothing"
	}
	// Normalize ALL-CAPS prefix inside multi-word strings like "HONOR 200 Lite" -> "Honor 200 Lite"
	for _, p := range [][2]string{
		{"honor ", "Honor "},
		{"huawei ", "Huawei "},
		{"samsung ", "Samsung "},
		{"xiaomi ", "Xiaomi "},
		{"infinix ", "Infinix "},
		{"tecno ", "Tecno "},
		{"motorola ", "Motorola "},
		{"lenovo ", "Lenovo "},
		{"realme ", "Realme "},
		{"nokia ", "Nokia "},
	} {
		if strings.HasPrefix(low, p[0]) {
			return p[1] + strings.TrimSpace(s[len(p[0]):])
		}
	}
	return s
}

func parseGooglePlayCSV(raw []byte) (map[string]string, error) {
	utf8Data := decodeUTF16LEIfNeeded(raw)
	reader := csv.NewReader(bytes.NewReader(utf8Data))
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true

	// Skip header row
	if _, err := reader.Read(); err != nil {
		return nil, err
	}

	out := make(map[string]string, 42000)
	for {
		rec, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(rec) < 4 {
			continue
		}
		brand := strings.TrimSpace(rec[0])
		marketing := strings.TrimSpace(rec[1])
		model := strings.TrimSpace(rec[3])
		if model == "" {
			continue
		}
		pretty := formatMarketingModel(brand, marketing, model)
		if pretty == "" {
			continue
		}
		key := strings.ToLower(model)
		// Prefer entries that actually have a marketing name (not identical to raw SKU)
		if prev, exists := out[key]; !exists || (strings.EqualFold(prev, model) && !strings.EqualFold(pretty, model)) {
			out[key] = pretty
		}
	}
	return out, nil
}
