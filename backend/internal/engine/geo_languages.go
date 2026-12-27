package engine

import (
	"net/http"
	"regexp"
	"strings"
)

// countrySpokenLanguages maps ISO-2 country codes to the languages realistically
// spoken/used on phones and browsers in that country (official + widespread 2nd/3rd languages).
var countrySpokenLanguages = map[string][]string{
	// CIS & Eastern Europe
	"RU": {"ru", "en"},
	"TJ": {"tg", "ru", "uz"},
	"KZ": {"kk", "ru"},
	"KG": {"ky", "ru"},
	"UZ": {"uz", "ru", "tg"},
	"TM": {"tk", "ru"},
	"AZ": {"az", "ru", "tr"},
	"AM": {"hy", "ru", "en"},
	"GE": {"ka", "ru", "en"},
	"BY": {"be", "ru"},
	"UA": {"uk", "ru"},
	"MD": {"ro", "ru", "uk"},
	"EE": {"et", "ru", "en"},
	"LV": {"lv", "ru", "en"},
	"LT": {"lt", "ru", "en", "pl"},
	"PL": {"pl", "en", "uk"},
	"CZ": {"cs", "sk", "en"},
	"SK": {"sk", "cs", "hu", "en"},
	"HU": {"hu", "en", "de"},
	"RO": {"ro", "hu", "en"},
	"BG": {"bg", "en", "ru", "tr"},
	"RS": {"sr", "en", "ru"},
	"HR": {"hr", "en", "de"},
	"SI": {"sl", "en", "de"},
	"BA": {"bs", "hr", "sr", "en"},
	"ME": {"sr", "cnr", "ru", "en"},
	"MK": {"mk", "sq", "en"},
	"AL": {"sq", "en", "it"},
	"GR": {"el", "en"},
	"CY": {"el", "tr", "en", "ru"},

	// Western & Northern Europe
	"GB": {"en"},
	"IE": {"en", "ga"},
	"DE": {"de", "en", "tr"},
	"AT": {"de", "en"},
	"CH": {"de", "fr", "it", "rm", "en"},
	"FR": {"fr", "en"},
	"BE": {"nl", "fr", "de", "en"},
	"NL": {"nl", "en"},
	"LU": {"fr", "de", "lb", "en", "pt"},
	"ES": {"es", "ca", "gl", "eu", "en"},
	"PT": {"pt", "en"},
	"IT": {"it", "en"},
	"SE": {"sv", "en"},
	"NO": {"no", "nb", "nn", "en"},
	"DK": {"da", "en"},
	"FI": {"fi", "sv", "en"},
	"IS": {"is", "en"},
	"MT": {"mt", "en", "it"},

	// North & Latin America
	"US": {"en", "es"},
	"CA": {"en", "fr"},
	"MX": {"es", "en"},
	"BR": {"pt", "en", "es"},
	"AR": {"es", "en"},
	"CL": {"es", "en"},
	"CO": {"es", "en"},
	"PE": {"es", "en"},
	"EC": {"es", "en"},
	"VE": {"es", "en"},
	"UY": {"es", "en"},
	"PY": {"es", "gn"},
	"BO": {"es"},
	"CR": {"es", "en"},
	"PA": {"es", "en"},
	"DO": {"es", "en"},
	"GT": {"es"},
	"HN": {"es"},
	"SV": {"es"},
	"NI": {"es"},
	"PR": {"es", "en"},

	// MENA & Turkey
	"TR": {"tr", "en", "ku", "ar"},
	"IL": {"he", "iw", "ar", "ru", "en"},
	"AE": {"ar", "en", "hi", "ur", "ru", "tl"},
	"SA": {"ar", "en", "ur", "hi"},
	"QA": {"ar", "en", "hi", "ur"},
	"KW": {"ar", "en"},
	"BH": {"ar", "en"},
	"OM": {"ar", "en"},
	"EG": {"ar", "en"},
	"MA": {"ar", "fr", "en"},
	"DZ": {"ar", "fr"},
	"TN": {"ar", "fr"},
	"JO": {"ar", "en"},
	"LB": {"ar", "fr", "en"},
	"IQ": {"ar", "ku", "en"},
	"IR": {"fa", "en"},

	// Asia & Oceania
	"AU": {"en"},
	"NZ": {"en", "mi"},
	"IN": {"hi", "en", "bn", "te", "mr", "ta", "ur", "gu", "kn", "ml", "pa"},
	"PK": {"ur", "en", "pa"},
	"BD": {"bn", "en"},
	"LK": {"si", "ta", "en"},
	"ID": {"id", "in", "en", "jv"},
	"MY": {"ms", "en", "zh", "ta"},
	"SG": {"en", "zh", "ms", "ta"},
	"PH": {"tl", "fil", "en"},
	"TH": {"th", "en"},
	"VN": {"vi", "en"},
	"KH": {"km", "en"},
	"MM": {"my", "en"},
	"CN": {"zh", "en"},
	"TW": {"zh", "en"},
	"HK": {"zh", "en"},
	"JP": {"ja", "en"},
	"KR": {"ko", "en"},
	"MN": {"mn", "ru", "en"},

	// Africa
	"ZA": {"en", "af", "zu", "xh"},
	"NG": {"en"},
	"KE": {"en", "sw"},
	"GH": {"en"},
	"TZ": {"sw", "en"},
	"UG": {"en", "sw"},
	"ET": {"am", "en"},
	"SN": {"fr"},
	"CI": {"fr"},
	"CM": {"fr", "en"},
}

// parseAllLanguages extracts all normalized ISO-639-1 language codes from Accept-Language.
func parseAllLanguages(header string) []string {
	if strings.TrimSpace(header) == "" {
		return nil
	}
	seen := make(map[string]struct{}, 4)
	var out []string
	for _, part := range strings.Split(header, ",") {
		code := strings.Split(strings.TrimSpace(part), ";")[0]
		code = strings.Split(code, "-")[0]
		code = strings.Split(code, "_")[0]
		code = strings.ToLower(strings.TrimSpace(code))
		if len(code) < 2 || code == "*" {
			continue
		}
		if _, ok := seen[code]; !ok {
			seen[code] = struct{}{}
			out = append(out, code)
		}
	}
	return out
}

// isGeoLanguageMismatch returns true when the visitor's country is known AND
// either Accept-Language is missing or NONE of the browser's languages match
// the realistic spoken languages of that country.
func isGeoLanguageMismatch(country, acceptLanguage string) bool {
	cc := strings.ToUpper(strings.TrimSpace(country))
	if cc == "" || cc == UnknownValue {
		return false
	}
	allowed, ok := countrySpokenLanguages[cc]
	if !ok || len(allowed) == 0 {
		return false
	}
	langs := parseAllLanguages(acceptLanguage)
	if len(langs) == 0 {
		return true
	}
	for _, userLang := range langs {
		for _, countryLang := range allowed {
			if userLang == countryLang {
				return false
			}
		}
	}
	return true
}

func cleanClientHint(val string) string {
	v := strings.TrimSpace(val)
	v = strings.Trim(v, `"`)
	return strings.TrimSpace(v)
}

var (
	reAndroidVer    = regexp.MustCompile(`(?i)Android\s+([0-9]+(?:\.[0-9]+)?)`)
	reIOSVer        = regexp.MustCompile(`(?i)(?:iPhone\s+OS|CPU\s+OS)\s+([0-9]+_[0-9]+(?:_[0-9]+)?)`)
	reMacOSVer      = regexp.MustCompile(`(?i)Mac\s+OS\s+X\s+([0-9]+[._][0-9]+(?:[._][0-9]+)?)`)
	reWinNTVer      = regexp.MustCompile(`(?i)Windows\s+NT\s+([0-9]+\.[0-9]+)`)
	reAndroidModel  = regexp.MustCompile(`(?i)Android\s+[0-9.]+;\s*([^;)]+?)(?:\s+Build/|\s*\))`)
	reLocaleToken   = regexp.MustCompile(`(?i)^[a-z]{2}(?:[-_][a-z]{2,4})?$`)
	reChromeVer     = regexp.MustCompile(`(?i)(?:Chrome|CriOS)/([0-9]+(?:\.[0-9]+){1,3})`)
	reSafariVer     = regexp.MustCompile(`(?i)Version/([0-9]+(?:\.[0-9]+){1,3})`)
	reFirefoxVer    = regexp.MustCompile(`(?i)(?:Firefox|FxiOS)/([0-9]+(?:\.[0-9]+){1,3})`)
	reEdgeVer       = regexp.MustCompile(`(?i)(?:Edg|EdgA|EdgiOS)/([0-9]+(?:\.[0-9]+){1,3})`)
	reOperaVer      = regexp.MustCompile(`(?i)(?:OPR|Opera)/([0-9]+(?:\.[0-9]+){1,3})`)
	reOperaMiniVer  = regexp.MustCompile(`(?i)Opera\s+Mini/([0-9]+(?:\.[0-9]+){1,3})`)
	reYandexVer     = regexp.MustCompile(`(?i)YaBrowser/([0-9]+(?:\.[0-9]+){1,3})`)
	reSamsungVer    = regexp.MustCompile(`(?i)SamsungBrowser/([0-9]+(?:\.[0-9]+){1,3})`)
	reUCVer         = regexp.MustCompile(`(?i)(?:UCBrowser|UCWEB)/([0-9]+(?:\.[0-9]+){1,3})`)
	reMiVer         = regexp.MustCompile(`(?i)MiuiBrowser/([0-9]+(?:\.[0-9]+){1,3})`)
	reHuaweiVer     = regexp.MustCompile(`(?i)HuaweiBrowser/([0-9]+(?:\.[0-9]+){1,3})`)
	reDDGVer        = regexp.MustCompile(`(?i)(?:DuckDuckGo|Ddg)/([0-9]+(?:\.[0-9]+){0,3})`)
	reVivaldiVer    = regexp.MustCompile(`(?i)Vivaldi/([0-9]+(?:\.[0-9]+){1,3})`)
	reBraveVer      = regexp.MustCompile(`(?i)Brave/([0-9]+(?:\.[0-9]+){1,3})`)
	reSnapchatVer   = regexp.MustCompile(`(?i)Snapchat/([0-9]+(?:\.[0-9]+){1,3})`)
	reWeChatVer     = regexp.MustCompile(`(?i)MicroMessenger/([0-9]+(?:\.[0-9]+){1,3})`)
	reLineVer       = regexp.MustCompile(`(?i)\bLine/([0-9]+(?:\.[0-9]+){1,3})`)
	reTelegramVer   = regexp.MustCompile(`(?i)Telegram-Android/([0-9]+(?:\.[0-9]+){1,3})`)
	reKaiOSVer      = regexp.MustCompile(`(?i)KaiOS/([0-9]+(?:\.[0-9]+){0,2})`)
	reTizenVer      = regexp.MustCompile(`(?i)Tizen\s+([0-9]+(?:\.[0-9]+){0,2})`)
	rePSVer         = regexp.MustCompile(`(?i)PlayStation\s+(?:4|5)[/\s]+([0-9]+(?:\.[0-9]+){0,2})`)
	reCHBrandVer    = regexp.MustCompile(`"([^"]+)";\s*v="([0-9]+(?:\.[0-9]+){1,3})"`)
)

func detectOSVersion(r *http.Request, rawUA, osName string) string {
	// 1. Prefer Sec-CH-UA-Platform-Version when provided by modern Chromium/Android browsers
	if chVer := cleanClientHint(r.Header.Get("Sec-CH-UA-Platform-Version")); chVer != "" && chVer != "0.0.0" {
		parts := strings.Split(chVer, ".")
		major := parts[0]
		if osName == "Windows" {
			// Per Chromium spec: major >= 13 is Windows 11, 1..12 is Windows 10
			if len(major) >= 2 && major >= "13" {
				return "11"
			}
			return "10"
		}
		if len(parts) >= 2 && parts[1] != "0" {
			return parts[0] + "." + parts[1]
		}
		return major
	}

	switch osName {
	case "Android", "HyperOS", "Fire OS":
		if m := reAndroidVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	case "iOS", "iPadOS":
		if m := reIOSVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return strings.ReplaceAll(m[1], "_", ".")
		}
	case "KaiOS":
		if m := reKaiOSVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	case "Tizen":
		if m := reTizenVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	case "PlayStation OS":
		if m := rePSVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	case "macOS":
		if m := reMacOSVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return strings.ReplaceAll(m[1], "_", ".")
		}
	case "Windows":
		if m := reWinNTVer.FindStringSubmatch(rawUA); len(m) > 1 {
			switch m[1] {
			case "10.0":
				return "10/11"
			case "6.3":
				return "8.1"
			case "6.2":
				return "8"
			case "6.1":
				return "7"
			default:
				return m[1]
			}
		}
	}
	return ""
}

func detectBrowserVersion(r *http.Request, rawUA, browserName string) string {
	// Check Sec-CH-UA-Full-Version-List first
	if fullList := r.Header.Get("Sec-CH-UA-Full-Version-List"); fullList != "" {
		matches := reCHBrandVer.FindAllStringSubmatch(fullList, -1)
		for _, m := range matches {
			brand := strings.ToLower(m[1])
			if strings.Contains(brand, "not") {
				continue
			}
			if (browserName == "Chrome" && strings.Contains(brand, "chrome")) ||
				(browserName == "Edge" && strings.Contains(brand, "edge")) ||
				(browserName == "Opera" && strings.Contains(brand, "opera")) ||
				(browserName == "Brave" && strings.Contains(brand, "brave")) ||
				(browserName == "Vivaldi" && strings.Contains(brand, "vivaldi")) ||
				(browserName == "Yandex Browser" && strings.Contains(brand, "yandex")) {
				return m[2]
			}
		}
	}

	var re *regexp.Regexp
	switch browserName {
	case "Edge":
		re = reEdgeVer
	case "Opera Mini":
		re = reOperaMiniVer
	case "Opera":
		re = reOperaVer
	case "Yandex Browser":
		re = reYandexVer
	case "Samsung Internet":
		re = reSamsungVer
	case "UC Browser":
		re = reUCVer
	case "Mi Browser":
		re = reMiVer
	case "Huawei Browser":
		re = reHuaweiVer
	case "DuckDuckGo":
		re = reDDGVer
	case "Vivaldi":
		re = reVivaldiVer
	case "Brave":
		re = reBraveVer
	case "Snapchat WebView":
		re = reSnapchatVer
	case "WeChat WebView":
		re = reWeChatVer
	case "Line WebView":
		re = reLineVer
	case "Telegram WebView":
		re = reTelegramVer
	case "Firefox":
		re = reFirefoxVer
	case "Chrome":
		re = reChromeVer
	case "Safari":
		re = reSafariVer
	}
	if re != nil {
		if m := re.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	}
	// Fallback for in-app WebViews (e.g. Telegram via Chrome Custom Tabs / Safari) when no app-specific version token exists
	if strings.HasSuffix(browserName, "WebView") {
		if m := reChromeVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
		if m := reSafariVer.FindStringSubmatch(rawUA); len(m) > 1 {
			return m[1]
		}
	}
	return ""
}

func cleanRawDeviceModel(code string) string {
	c := strings.TrimSpace(strings.Trim(code, `"'`))
	if c == "" {
		return ""
	}
	// Strip firmware build suffix like "SAMSUNG SM-A320FL/A320FLXXS9CTK2" or "SM-G991B Build/RP1A"
	if idx := strings.Index(c, "/"); idx > 0 {
		c = strings.TrimSpace(c[:idx])
	}
	if idx := strings.Index(strings.ToLower(c), " build"); idx > 0 {
		c = strings.TrimSpace(c[:idx])
	}
	// Normalize ALL-CAPS brand prefixes
	brandPrefixes := [][2]string{
		{"samsung ", "Samsung "},
		{"xiaomi ", "Xiaomi "},
		{"redmi ", "Redmi "},
		{"huawei ", "Huawei "},
		{"honor ", "Honor "},
		{"motorola ", "Motorola "},
		{"lenovo ", "Lenovo "},
		{"realme ", "Realme "},
		{"oneplus ", "OnePlus "},
		{"infinix ", "Infinix "},
		{"tecno ", "Tecno "},
		{"nokia ", "Nokia "},
		{"sony ", "Sony "},
		{"vivo ", "Vivo "},
		{"oppo ", "OPPO "},
		{"poco ", "POCO "},
	}
	low := strings.ToLower(c)
	for _, bp := range brandPrefixes {
		if strings.HasPrefix(low, bp[0]) {
			c = bp[1] + strings.TrimSpace(c[len(bp[0]):])
			break
		}
	}
	return strings.TrimSpace(c)
}

func mapModelCode(code string) string {
	c := cleanRawDeviceModel(code)
	if c == "" {
		return UnknownValue
	}
	// 1. Check official Google Play Supported Devices DB (~40,000+ Android models in RAM)
	if pretty := LookupGlobalDeviceModel(c); pretty != "" {
		return pretty
	}
	// If "Samsung SM-..." strip leading "Samsung " for SM- code lookup so we never produce "Samsung Samsung SM-..."
	lookup := c
	if strings.HasPrefix(strings.ToLower(lookup), "samsung sm-") {
		lookup = strings.TrimSpace(lookup[len("samsung "):])
		if pretty := LookupGlobalDeviceModel(lookup); pretty != "" {
			return pretty
		}
	}
	cl := strings.ToLower(lookup)
	switch {
	case strings.HasPrefix(cl, "sm-s93"):
		return "Samsung Galaxy S25"
	case strings.HasPrefix(cl, "sm-s928"):
		return "Samsung Galaxy S24 Ultra"
	case strings.HasPrefix(cl, "sm-s92"):
		return "Samsung Galaxy S24"
	case strings.HasPrefix(cl, "sm-s918"):
		return "Samsung Galaxy S23 Ultra"
	case strings.HasPrefix(cl, "sm-s91"):
		return "Samsung Galaxy S23"
	case strings.HasPrefix(cl, "sm-s90"):
		return "Samsung Galaxy S22"
	case strings.HasPrefix(cl, "sm-a55"):
		return "Samsung Galaxy A55"
	case strings.HasPrefix(cl, "sm-a54"):
		return "Samsung Galaxy A54"
	case strings.HasPrefix(cl, "sm-a35"):
		return "Samsung Galaxy A35"
	case strings.HasPrefix(cl, "sm-a15"):
		return "Samsung Galaxy A15"
	case strings.HasPrefix(cl, "sm-f9"):
		return "Samsung Galaxy Z Fold"
	case strings.HasPrefix(cl, "sm-f7"):
		return "Samsung Galaxy Z Flip"
	case strings.HasPrefix(cl, "sm-"):
		return "Samsung " + lookup
	case strings.Contains(cl, "pixel 9"):
		return "Google Pixel 9"
	case strings.Contains(cl, "pixel 8"):
		return "Google Pixel 8"
	case strings.Contains(cl, "pixel 7"):
		return "Google Pixel 7"
	case strings.Contains(cl, "pixel"):
		if strings.HasPrefix(cl, "google ") {
			return c
		}
		return "Google " + c
	case strings.Contains(cl, "poco"):
		return c
	case strings.Contains(cl, "redmi"):
		if strings.HasPrefix(cl, "xiaomi ") {
			return c
		}
		return "Xiaomi " + c
	case strings.Contains(cl, "xiaomi"):
		return c
	case strings.HasPrefix(cl, "rmx"):
		return "Realme " + c
	case strings.HasPrefix(cl, "cph"):
		return "OPPO " + c
	case strings.HasPrefix(cl, "v2") && len(c) <= 8:
		return "Vivo " + c
	case strings.Contains(cl, "tecno"):
		return c
	case strings.Contains(cl, "infinix"):
		return c
	case strings.Contains(cl, "honor"):
		return c
	case strings.Contains(cl, "huawei"):
		return c
	case strings.Contains(cl, "oneplus"):
		return c
	case strings.Contains(cl, "moto"):
		if strings.HasPrefix(cl, "motorola ") {
			return c
		}
		return "Motorola " + c
	}
	return c
}

// extractAndroidModelFromUA extracts the Android device model from parenthesized UA tokens,
// properly handling WebView suffixes ("; wv)") and locale prefixes ("ru-ru; SM-A145F Build/...").
func extractAndroidModelFromUA(rawUA string) string {
	start := strings.IndexByte(rawUA, '(')
	if start < 0 {
		return ""
	}
	end := strings.IndexByte(rawUA[start+1:], ')')
	if end < 0 {
		return ""
	}
	inside := rawUA[start+1 : start+1+end]
	parts := strings.Split(inside, ";")
	seenAndroid := false
	for _, rawPart := range parts {
		tok := strings.TrimSpace(rawPart)
		if tok == "" {
			continue
		}
		if !seenAndroid {
			if strings.HasPrefix(strings.ToLower(tok), "android") {
				seenAndroid = true
			}
			continue
		}
		// Strip trailing Build/...
		if idx := strings.Index(strings.ToLower(tok), " build/"); idx > 0 {
			tok = strings.TrimSpace(tok[:idx])
		}
		if tok == "" || tok == "K" ||
			strings.EqualFold(tok, "wv") ||
			strings.EqualFold(tok, "mobile") ||
			strings.EqualFold(tok, "mobile vr") ||
			strings.EqualFold(tok, "u") ||
			strings.EqualFold(tok, "linux") ||
			reLocaleToken.MatchString(tok) {
			continue
		}
		if len(tok) >= 2 && len(tok) <= 48 {
			return tok
		}
	}
	return ""
}

func detectDeviceModelEnhanced(r *http.Request, rawUA, ua string) string {
	// 1. Prefer Sec-CH-UA-Model Client Hint if present (bypasses Chrome Android "K" UA reduction!)
	if chModel := cleanClientHint(r.Header.Get("Sec-CH-UA-Model")); chModel != "" && chModel != "K" {
		return mapModelCode(chModel)
	}

	// 2. Extract real Android device model token from User-Agent (handles WebView "; wv" & locale prefixes)
	if strings.Contains(ua, "android") {
		if tok := extractAndroidModelFromUA(rawUA); tok != "" {
			return mapModelCode(tok)
		}
		if m := reAndroidModel.FindStringSubmatch(rawUA); len(m) > 1 {
			tok := strings.TrimSpace(m[1])
			if idx := strings.LastIndex(tok, ";"); idx >= 0 {
				tok = strings.TrimSpace(tok[idx+1:])
			}
			if tok != "" && tok != "K" && !strings.EqualFold(tok, "wv") && !strings.EqualFold(tok, "Mobile") && len(tok) >= 2 && len(tok) <= 48 {
				return mapModelCode(tok)
			}
		}
	}

	// 3. Fallback to standard UA heuristics
	return detectDeviceModel(rawUA, ua)
}
