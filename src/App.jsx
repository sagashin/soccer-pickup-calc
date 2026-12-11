import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import {
  MapPin,
  Clock,
  Navigation,
  Plus,
  Trash2,
  Home,
  Car,
  Train,
  Check,
  AlertCircle,
  Sparkles,
  RotateCcw,
  Calendar,
  CalendarCheck,
  Camera,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CheckSquare,
  Edit2,
  Share2,
  Copy,
  BookOpen,
  X,
  Cloud,
  Settings,
} from 'lucide-react';
import PlaceAutocompleteInput from './PlaceAutocompleteInput';
import ErrorBoundary from './ErrorBoundary';
const RouteMap = lazy(() => import('./RouteMap'));
const ScheduleImageImporter = lazy(() => import('./ScheduleImageImporter'));
const NearbySpotsSection = lazy(() => import('./NearbySpotsSection'));
const ScheduleCalendarView = lazy(() => import('./ScheduleCalendarView'));
const MatchWeatherChecklist = lazy(() => import('./MatchWeatherChecklist'));
const GoogleMapsKeyModal = lazy(() => import('./GoogleMapsKeyModal'));
const TeamVaultView = lazy(() => import('./TeamVaultView'));
const FamilyCloudModal = lazy(() => import('./FamilyCloudModal'));
const KidsModeView = lazy(() => import('./KidsModeView'));
const SettingsDrawerModal = lazy(() => import('./SettingsDrawerModal'));
import { safeGetItem, safeSetItem } from './utils/storage';
import { openLineShare } from './utils/urlUtils';
import {
  findMatchingVenueDocs,
  mergeImportedVenueDocs,
  mergeImportedFitnessRecords,
  mergeImportedCoachNotes,
} from './teamVaultStore';
import {
  parseFamilyShareUrl,
  parseSharePayloadObject,
  mergeImportedEvents,
  getSavedSchedules,
  CATEGORY_COLORS,
} from './scheduleStore';
import { fetchNearbySpots } from './nearbySpots';
import {
  getSavedGoogleMapsApiKey,
  fetchGoogleDrivingRouteWithTraffic,
} from './googleMapsClient';
import {
  fetchGoogleTransitRoute,
  fetchNearbyStations,
  buildYahooTransitUrl,
  buildGoogleTransitUrl,
} from './transitService';
import {
  saveCachedCoords,
  geocodeAddress,
  calculateHubenyDistanceKm,
} from './geoUtils';

const STORAGE_KEYS = {
  ORIGIN: 'soccer_pickup_origin_v1',
  PRESETS: 'soccer_pickup_presets_v1',
  RECENT_VENUES: 'soccer_pickup_recent_venues_v1',
  BUFFER: 'soccer_pickup_buffer_v1',
  ARRIVAL_TIME: 'soccer_pickup_arrival_v1',
  TRAVEL_DATE: 'soccer_pickup_date_v1',
  DESTINATION: 'soccer_pickup_destination_v1',
  SELECTED_PRESET: 'soccer_pickup_selected_preset_v1',
  TRANSPORT_MODE: 'soccer_pickup_transport_mode_v1',
};

const DEFAULT_ORIGIN = '赤羽駅';
const DEFAULT_DESTINATION = '埼玉県さいたま市緑区大門2372-1';

const DEFAULT_PRESETS = [
  { id: 'preset-1', name: 'J-foot浦和美園', query: '埼玉県さいたま市緑区大門2372-1' },
  { id: 'preset-2', name: '浦和学院高校 (サッカー場)', query: '埼玉県さいたま市緑区代山172' },
  { id: 'preset-3', name: '埼スタ2002 第2グラウンド', query: '埼玉県さいたま市緑区美園2-1' },
  { id: 'preset-4', name: 'レッズランド (桜区)', query: '埼玉県さいたま市桜区下大久保1771' },
  { id: 'preset-5', name: 'SFAフットボールセンター (加須)', query: '埼玉県加須市騎西598-1' },
];

const BUFFER_OPTIONS = [
  { label: 'なし (0分)', value: 0 },
  { label: '5分前', value: 5 },
  { label: '10分前', value: 10 },
  { label: '15分前', value: 15 },
  { label: '20分前', value: 20 },
  { label: '30分前', value: 30 },
];

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];

function formatLocalDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getQuickDates() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  // 次の土曜
  const nextSat = new Date(today);
  const daysUntilSat = (6 - today.getDay() + 7) % 7 || 7;
  nextSat.setDate(today.getDate() + (today.getDay() === 6 ? 0 : daysUntilSat));

  // 次の日曜
  const nextSun = new Date(today);
  const daysUntilSun = (0 - today.getDay() + 7) % 7 || 7;
  nextSun.setDate(today.getDate() + (today.getDay() === 0 ? 0 : daysUntilSun));

  const list = [
    { id: 'today', label: '今日', dateStr: formatLocalDate(today), dayName: WEEKDAYS_JA[today.getDay()] },
    { id: 'tomorrow', label: '明日', dateStr: formatLocalDate(tomorrow), dayName: WEEKDAYS_JA[tomorrow.getDay()] },
  ];

  const satStr = formatLocalDate(nextSat);
  if (!list.some((item) => item.dateStr === satStr)) {
    list.push({ id: 'sat', label: '今度の土曜', dateStr: satStr, dayName: '土' });
  }

  const sunStr = formatLocalDate(nextSun);
  if (!list.some((item) => item.dateStr === sunStr)) {
    list.push({ id: 'sun', label: '今度の日曜', dateStr: sunStr, dayName: '日' });
  }

  return list;
}

/**
 * 時間（分）を「○時間○分」または「○分」にフォーマット（例: 90 -> 1時間30分）
 */
function formatMinutesLabel(minutes) {
  if (!minutes || minutes <= 0) return '0分';
  const m = Math.round(minutes);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}時間` : `${h}時間${rem}分`;
}

/**
 * 分数レンジをGoogleマップ風に「通常 1時間30分〜2時間10分」とフォーマット
 */
function formatDurationRange(minM, maxM) {
  const minText = formatMinutesLabel(minM);
  const maxText = formatMinutesLabel(maxM);
  if (minM === maxM) return minText;
  return `通常 ${minText}〜${maxText}`;
}

/**
 * 分数レンジの短縮表示（例: 1時間30分〜2時間10分）
 */
function formatMinutesRangeShort(minM, maxM) {
  const minText = formatMinutesLabel(minM);
  const maxText = formatMinutesLabel(maxM);
  if (minM === maxM) return minText;
  return `${minText}〜${maxText}`;
}

/**
 * Googleマップの統計渋滞実績（通常〜最大幅）に準拠した所要時間レンジ計算
 */
function calculateDriveDurationRange(baseMinutes, dateStr, timeStr) {
  if (!baseMinutes || baseMinutes <= 0) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !/^\d{2}:\d{2}$/.test(timeStr || '')) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hhRaw, mmRaw] = timeStr.split(':').map(Number);
  const hh = Number.isNaN(hhRaw) ? 12 : hhRaw;
  const mm = Number.isNaN(mmRaw) ? 0 : mmRaw;
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0: Sun, 6: Sat
  const isWeekend = day === 0 || day === 6;

  // 走行中間時間帯で交通状況を判定
  const midMinutes = hh * 60 + mm - Math.round(baseMinutes / 2);
  const hour = ((midMinutes / 60) + 24) % 24;

  let minMultiplier = 1.0;
  let maxMultiplier = 1.35;
  let situation = '通常のスムーズな交通量';

  if (isWeekend) {
    if (hour >= 7 && hour <= 11) {
      // 週末の朝: レジャー・遠征・行楽ラッシュ（最大1.65〜1.75倍）
      minMultiplier = 1.0;
      maxMultiplier = 1.72;
      situation = `${WEEKDAYS_JA[day]}曜・朝の遠征・お出かけ混雑ピーク`;
    } else if (hour >= 15.5 && hour <= 19.5) {
      // 週末の夕方: 帰宅ラッシュ
      minMultiplier = 1.05;
      maxMultiplier = 1.75;
      situation = `${WEEKDAYS_JA[day]}曜・夕方の帰宅混雑ピーク`;
    } else if (hour > 11 && hour < 15.5) {
      minMultiplier = 1.0;
      maxMultiplier = 1.45;
      situation = `${WEEKDAYS_JA[day]}曜・日中のお出かけ交通量`;
    } else {
      minMultiplier = 1.0;
      maxMultiplier = 1.25;
      situation = `${WEEKDAYS_JA[day]}曜・早朝/夜間（スムーズ）`;
    }
  } else {
    if (hour >= 7 && hour <= 9.5) {
      // 平日朝: 通勤・通学・物流ラッシュ（最大1.70倍）
      minMultiplier = 1.0;
      maxMultiplier = 1.72;
      situation = `平日 (${WEEKDAYS_JA[day]})・朝の通勤混雑ピーク`;
    } else if (hour >= 16.5 && hour <= 19.5) {
      // 平日夕方: 送迎・帰宅混雑
      minMultiplier = 1.05;
      maxMultiplier = 1.70;
      situation = `平日 (${WEEKDAYS_JA[day]})・夕方の送迎・帰宅混雑ピーク`;
    } else if (hour > 9.5 && hour < 16.5) {
      minMultiplier = 1.0;
      maxMultiplier = 1.38;
      situation = `平日 (${WEEKDAYS_JA[day]})・日中通常交通量`;
    } else {
      minMultiplier = 1.0;
      maxMultiplier = 1.25;
      situation = `平日 (${WEEKDAYS_JA[day]})・早朝/夜間（スムーズ）`;
    }
  }

  const minM = Math.max(1, Math.round(baseMinutes * minMultiplier));
  const maxM = Math.max(minM + (baseMinutes >= 20 ? 10 : 5), Math.round(baseMinutes * maxMultiplier));
  const standardM = Math.round((minM + maxM) / 2);

  return {
    minMinutes: minM,
    maxMinutes: maxM,
    standardMinutes: standardM,
    situation,
    formattedRange: formatDurationRange(minM, maxM),
    formattedShort: formatMinutesRangeShort(minM, maxM),
  };
}

function getAutoTrafficInfo(dateStr, timeStr, estimatedMinutes = 35) {
  const safeDateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') ? dateStr : formatLocalDate(new Date());
  const safeTimeStr = /^\d{2}:\d{2}$/.test(timeStr || '') ? timeStr : '12:00';
  const [y, m, d] = safeDateStr.split('-').map(Number);
  const [hhRaw, mmRaw] = safeTimeStr.split(':').map(Number);
  const hh = Number.isNaN(hhRaw) ? 12 : hhRaw;
  const mm = Number.isNaN(mmRaw) ? 0 : mmRaw;
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0: Sun, 6: Sat
  const isWeekend = day === 0 || day === 6;

  // 走行中の中間時間帯（現地到着目標時刻 - 想定走行時間の半分）でラッシュを判定
  const midTotalMinutes = hh * 60 + mm - Math.round((estimatedMinutes || 35) / 2);
  const hourDecimal = ((midTotalMinutes / 60) + 24) % 24;

  if (isWeekend) {
    if (hourDecimal >= 8 && hourDecimal <= 18.5) {
      return { multiplier: 1.25, reason: `${WEEKDAYS_JA[day]}曜・日中お出かけ混雑見込み (1.25x)` };
    }
    return { multiplier: 1.0, reason: `${WEEKDAYS_JA[day]}曜・早朝/夜間スムーズ (1.0x)` };
  } else {
    if (hourDecimal >= 7 && hourDecimal <= 9.5) {
      return { multiplier: 1.35, reason: `平日 (${WEEKDAYS_JA[day]})・朝ラッシュ考慮 (1.35x)` };
    }
    if (hourDecimal >= 16.5 && hourDecimal <= 19.5) {
      return { multiplier: 1.35, reason: `平日 (${WEEKDAYS_JA[day]})・夕方送迎ラッシュ考慮 (1.35x)` };
    }
    return { multiplier: 1.1, reason: `平日 (${WEEKDAYS_JA[day]})・日中通常交通量 (1.1x)` };
  }
}

async function fetchOsrmRoute(originCoords, destCoords) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://router.project-osrm.org/route/v1/driving/${originCoords.lon},${originCoords.lat};${destCoords.lon},${destCoords.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
        const route = data.routes[0];
        // OSRMの生durationは信号のない理想最高速基準。
        // 日本の市街地・一般道は信号待ち（約400〜500m毎）や右折待ちがあるため、
        // 実効平均速度は時速約20〜28km/h（OSRM理論値の約1.35〜1.45倍の時間）となる。
        const distanceKm = route.distance / 1000;
        const rawSpeedKmh = route.duration > 0 ? distanceKm / (route.duration / 3600) : 30;
        // 高速道路区間（時速70km以上）は1.12倍、郊外幹線道（45〜70km）は1.28倍、市街地一般道は1.42倍
        const japanRealTrafficFactor =
          rawSpeedKmh >= 70 ? 1.12 : rawSpeedKmh >= 45 ? 1.28 : 1.42;
        const adjustedSeconds = Math.round(route.duration * japanRealTrafficFactor);

        return {
          durationSeconds: adjustedSeconds,
          distanceMeters: route.distance,
          geometry: route.geometry,
        };
      }
    }
  } catch (e) {
    console.warn('OSRM router error or timeout, falling back to estimated distance:', e);
  }

  // サーバーエラーやタイムアウト時は、直線距離 × 1.35 (実道係数) + 平均時速32kmで即座に概算
  const straightKm = calculateHubenyDistanceKm(
    originCoords.lat,
    originCoords.lon,
    destCoords.lat,
    destCoords.lon
  );
  const roadKm = Math.max(0.8, straightKm * 1.35);
  const durationSeconds = Math.round((roadKm / 32) * 3600);

  return {
    durationSeconds,
    distanceMeters: Math.round(roadKm * 1000),
    geometry: {
      type: 'LineString',
      coordinates: [
        [originCoords.lon, originCoords.lat],
        [destCoords.lon, destCoords.lat],
      ],
    },
    isEstimatedFallback: true,
  };
}

function subtractMinutesFromTime(timeStr, totalMinutesToSubtract) {
  if (!/^\d{2}:\d{2}$/.test(String(timeStr || ''))) return null;
  const [hoursStr, minutesStr] = timeStr.split(':');
  const hours = parseInt(hoursStr, 10);
  const minutes = parseInt(minutesStr, 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;

  let totalMinutes = hours * 60 + minutes - totalMinutesToSubtract;
  let dayOffset = 0;

  while (totalMinutes < 0) {
    totalMinutes += 24 * 60;
    dayOffset -= 1;
  }
  totalMinutes = totalMinutes % (24 * 60);

  const outHours = Math.floor(totalMinutes / 60);
  const outMinutes = totalMinutes % 60;

  return {
    formatted: `${String(outHours).padStart(2, '0')}:${String(outMinutes).padStart(2, '0')}`,
    hours: outHours,
    minutes: outMinutes,
    dayOffset,
  };
}

function formatJapaneseDateLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  const w = WEEKDAYS_JA[dt.getDay()];
  return `${m}月${d}日(${w})`;
}

const FAMILY_STORAGE_KEY = 'soccer_pickup_family_id_v1';

function readSavedFamilyId() {
  return String(safeGetItem(FAMILY_STORAGE_KEY, '')).trim();
}

function hasFamilyInviteInUrl() {
  if (typeof window === 'undefined') return false;
  return (
    /[#&?]family=/.test(window.location.hash || '') ||
    /[?&]family=/.test(window.location.search || '')
  );
}

function LazyTabFallback() {
  return (
    <div className="bg-white rounded-3xl p-8 text-center border border-slate-200/80 shadow-sm flex flex-col items-center justify-center gap-2">
      <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-bold text-slate-500">読み込み中...</span>
    </div>
  );
}

export default function App() {
  const [origin, setOrigin] = useState(() => {
    const saved = safeGetItem(STORAGE_KEYS.ORIGIN, '');
    if (!saved || saved === '二子玉川駅') {
      return DEFAULT_ORIGIN;
    }
    return saved;
  });
  const [originSavedToast, setOriginSavedToast] = useState(false);

  const [presets, setPresets] = useState(() => {
    try {
      const saved = safeGetItem(STORAGE_KEYS.PRESETS, null);
      if (!saved) return DEFAULT_PRESETS;
      let parsed = JSON.parse(saved);
      if (
        Array.isArray(parsed) &&
        parsed.some((p) => p?.name === '味の素スタジアム (調布)' || p?.name === '新横浜公園 (日産フィールド)')
      ) {
        return DEFAULT_PRESETS;
      }
      if (Array.isArray(parsed)) {
        parsed = parsed.map((p) => {
          if (p && typeof p.name === 'string' && p.name.length <= 1 && p.query && p.query.length > 1) {
            const cleanQ = p.query.trim();
            const parts = cleanQ.split(/\s+/);
            const lastPart = parts[parts.length - 1];
            const fixedName =
              parts.length > 1 && lastPart.length >= 2 && /[^\d\-\s丁目番地号]/.test(lastPart)
                ? lastPart
                : cleanQ;
            return {
              ...p,
              name: fixedName.length > 20 ? fixedName.slice(0, 19) + '…' : fixedName,
            };
          }
          return p;
        });
      }
      return parsed;
    } catch {
      return DEFAULT_PRESETS;
    }
  });

  // 最近検索・利用した会場履歴
  const [recentVenues, setRecentVenues] = useState(() => {
    try {
      const saved = safeGetItem(STORAGE_KEYS.RECENT_VENUES, null);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [destination, setDestination] = useState(() => {
    const saved = safeGetItem(STORAGE_KEYS.DESTINATION, '');
    if (!saved || saved === '東京都調布市西町376-3') {
      return DEFAULT_DESTINATION;
    }
    return saved;
  });
  const [selectedPresetId, setSelectedPresetId] = useState(() => {
    const saved = safeGetItem(STORAGE_KEYS.SELECTED_PRESET, null);
    if (saved === null || saved === 'preset-1') return 'preset-1';
    return saved || null;
  });
  const [destinationCandidates, setDestinationCandidates] = useState([]);

  const [travelDate, setTravelDate] = useState(() => {
    const todayStr = formatLocalDate(new Date());
    const saved = safeGetItem(STORAGE_KEYS.TRAVEL_DATE, '');
    if (!saved || saved < todayStr) {
      return todayStr;
    }
    return saved;
  });

  const [arrivalTime, setArrivalTime] = useState(() => {
    return safeGetItem(STORAGE_KEYS.ARRIVAL_TIME, '') || '17:00';
  });

  const [bufferMinutes, setBufferMinutes] = useState(() => {
    const saved = safeGetItem(STORAGE_KEYS.BUFFER, null);
    const parsed = saved !== null ? parseInt(saved, 10) : 15;
    return Number.isNaN(parsed) ? 15 : parsed;
  });

  // 移動手段モード: 'car' (車) | 'train' (電車・公共交通機関)
  const [transportMode, setTransportMode] = useState(() => {
    return safeGetItem(STORAGE_KEYS.TRANSPORT_MODE, '') || 'car';
  });

  // Googleマップで確認した実際の所要時間を直接入力して上書きできるオプション (車)
  const [manualDriveMinutes, setManualDriveMinutes] = useState('');
  // 乗換案内で確認した電車の所要時間を直接入力して上書きできるオプション (電車)
  const [manualTransitMinutes, setManualTransitMinutes] = useState('');
  // 所要時間の手動微調整フォーム展開ステート（デフォルトは折りたたみ）
  const [showManualOverride, setShowManualOverride] = useState(false);
  // 電車ルートの詳細ステップ展開ステート
  const [showTransitDetails, setShowTransitDetails] = useState(false);

  // 「試合日程」から逆算ナビに連携された現在選択中の試合イベント
  const [activeScheduleEvent, setActiveScheduleEvent] = useState(null);
  // 逆算結果単体のコピー完了フィードバック
  const [singleShareCopied, setSingleShareCopied] = useState(false);

  // プリセット追加フォーム用
  const [showAddPreset, setShowAddPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetQuery, setNewPresetQuery] = useState('');

  // ルート計算結果ステート (車 & 電車)
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [routeResult, setRouteResult] = useState(null);
  const [transitResult, setTransitResult] = useState(null);
  const [nearbyStations, setNearbyStations] = useState([]);

  // 目的地周辺スポット (駐車場 & コンビニ) ステート
  const [nearbyParkings, setNearbyParkings] = useState([]);
  const [nearbyConveniences, setNearbyConveniences] = useState([]);
  const [spotsLoading, setSpotsLoading] = useState(false);
  const [spotsError, setSpotsError] = useState('');
  const [spotFilter, setSpotFilter] = useState('all');
  const [selectedSpotId, setSelectedSpotId] = useState(null);

  // Google Maps API設定モーダル
  const [isGmapsModalOpen, setIsGmapsModalOpen] = useState(false);
  const [gmapsApiKey, setGmapsApiKey] = useState(() => getSavedGoogleMapsApiKey());

  // UIタブ切り替え ('calc' | 'schedule' | 'spots' | 'checklist')
  const [activeTab, setActiveTab] = useState('calc');
  // スケジュール画像インポーターのモーダル展開ステート
  const [isScheduleImporterOpen, setIsScheduleImporterOpen] = useState(false);
  const [scheduleRefreshKey, setScheduleRefreshKey] = useState(0);
  const [vaultRefreshKey, setVaultRefreshKey] = useState(0);
  // 家族共有リンクから受信した際の通知トースト ({ type: 'success' | 'error', message, subtext } または文字列)
  const [familySyncToast, setFamilySyncToast] = useState(null);
  const [shareLoading, setShareLoading] = useState(false);
  const toastTimerRef = useRef(null);
  // 家族クラウド同期（Firestore）ステート
  const [isFamilyCloudModalOpen, setIsFamilyCloudModalOpen] = useState(false);
  const [familyId, setFamilyId] = useState(() => readSavedFamilyId());

  // 👦 こどもモード（かんたん表示）＆ 設定モーダル ＆ その他操作折りたたみ
  const [kidsMode, setKidsMode] = useState(() => safeGetItem('soccer_pickup_kids_mode_v1', '') === '1');
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const handleToggleKidsMode = useCallback((nextVal) => {
    setKidsMode((prev) => {
      const resolved = typeof nextVal === 'boolean' ? nextVal : !prev;
      safeSetItem('soccer_pickup_kids_mode_v1', resolved ? '1' : '0');
      return resolved;
    });
  }, []);

  // 当日カウントダウン用 1分タイマー
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const showFamilyToast = useCallback((payload, durationMs = 6000) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!payload) {
      setFamilySyncToast(null);
      return;
    }
    const normalized =
      typeof payload === 'string'
        ? { type: 'success', message: payload, subtext: '' }
        : { type: payload.type || 'success', message: payload.message || '', subtext: payload.subtext || '' };
    setFamilySyncToast(normalized);
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => {
        setFamilySyncToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // localStorage 容量超過などの保存エラー通知を購読
  useEffect(() => {
    const onStorageError = () => {
      showFamilyToast(
        {
          type: 'error',
          message: '⚠️ 端末の保存容量がいっぱいです',
          subtext: '一部の変更が保存できませんでした。不要な予定や添付データを整理してください。',
        },
        8000
      );
    };
    window.addEventListener('soccer-pickup-storage-error', onStorageError);
    return () => window.removeEventListener('soccer-pickup-storage-error', onStorageError);
  }, [showFamilyToast]);

  // 家族招待リンク (#family=... / ?family=...) の自動参加チェック（該当URL時のみ動的ロード）
  useEffect(() => {
    if (!hasFamilyInviteInUrl()) return;
    let cancelled = false;
    import('./firebaseSync')
      .then(({ parseFamilyInviteUrl, saveFamilyId }) => {
        if (cancelled) return;
        const invitedFamilyId = parseFamilyInviteUrl();
        if (invitedFamilyId) {
          saveFamilyId(invitedFamilyId);
          setFamilyId(invitedFamilyId);
          showFamilyToast({
            type: 'success',
            message: `☁️ 家族グループ「${invitedFamilyId}」に参加しました！`,
            subtext: '予定とチームノートが自動でクラウド同期されます',
          });
          try {
            const cleanUrl = window.location.origin + window.location.pathname;
            window.history.replaceState(null, '', cleanUrl);
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        console.warn('Failed to load family sync module for invite:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [showFamilyToast]);

  // 家族クラウド自動リアルタイム同期（familyId がある場合のみ動的ロード）
  useEffect(() => {
    if (!familyId) return;
    let cancelled = false;
    let syncMod = null;

    import('./firebaseSync')
      .then((mod) => {
        if (cancelled) return;
        syncMod = mod;
        // 初回マージ
        mod.pullFromCloud(familyId).then((res) => {
          if (!cancelled && res.success && (res.addedEvents > 0 || res.updatedEvents > 0)) {
            setScheduleRefreshKey((k) => k + 1);
            setVaultRefreshKey((k) => k + 1);
          }
        });

        // リアルタイム購読開始
        mod.startFamilyRealtimeSync({
          onDataUpdated: (result) => {
            if (cancelled) return;
            setScheduleRefreshKey((k) => k + 1);
            setVaultRefreshKey((k) => k + 1);
            showFamilyToast({
              type: 'success',
              message: `☁️ ${result.lastUpdatedBy}がデータを更新しました`,
              subtext: 'カレンダーとチームノートに最新内容が反映されました',
            });
          },
        });
      })
      .catch((err) => {
        console.warn('Failed to initialize family realtime sync:', err);
      });

    return () => {
      cancelled = true;
      syncMod?.stopFamilyRealtimeSync();
    };
  }, [familyId, showFamilyToast]);

  // 予定やノートが変更されたときにカレンダーを更新し、クラウドにも自動反映するハンドラー
  const handleSchedulesChanged = useCallback(() => {
    setScheduleRefreshKey((k) => k + 1);
    if (readSavedFamilyId()) {
      import('./firebaseSync')
        .then((mod) => mod.pushAllToCloud())
        .catch((err) => console.warn('pushAllToCloud failed:', err));
    }
  }, []);

  const handleVaultChanged = useCallback(() => {
    setVaultRefreshKey((k) => k + 1);
    if (readSavedFamilyId()) {
      import('./firebaseSync')
        .then((mod) => mod.pushAllToCloud())
        .catch((err) => console.warn('pushAllToCloud failed:', err));
    }
  }, []);

  // 家族共有リンク (?share=... および旧 ?sync=... / #sync=...) の自動同期受信チェック
  useEffect(() => {
    let cancelled = false;

    const applyImportedSharedData = (sharedData) => {
      if (!sharedData || cancelled) return;

      const syncToastParts = [];
      let shouldOpenSchedule = false;
      let shouldOpenVault = false;

      if (Array.isArray(sharedData)) {
        if (sharedData.length > 0) {
          const res = mergeImportedEvents(sharedData);
          syncToastParts.push(
            `日程${sharedData.length}件（新規${res.addedCount}・更新${res.updatedCount}）`
          );
          shouldOpenSchedule = true;
        }
      } else if (typeof sharedData === 'object') {
        if (Array.isArray(sharedData.schedules) && sharedData.schedules.length > 0) {
          const res = mergeImportedEvents(sharedData.schedules);
          syncToastParts.push(
            `日程${sharedData.schedules.length}件（新規${res.addedCount}・更新${res.updatedCount}）`
          );
          shouldOpenSchedule = true;
        }
        if (Array.isArray(sharedData.venueDocs) && sharedData.venueDocs.length > 0) {
          mergeImportedVenueDocs(sharedData.venueDocs);
          syncToastParts.push(`会場ルール${sharedData.venueDocs.length}件`);
          shouldOpenVault = true;
        }
        if (Array.isArray(sharedData.fitnessRecords) && sharedData.fitnessRecords.length > 0) {
          mergeImportedFitnessRecords(sharedData.fitnessRecords);
          syncToastParts.push(`体力測定${sharedData.fitnessRecords.length}件`);
          shouldOpenVault = true;
        }
        if (Array.isArray(sharedData.coachNotes) && sharedData.coachNotes.length > 0) {
          mergeImportedCoachNotes(sharedData.coachNotes);
          syncToastParts.push(`コーチ助言${sharedData.coachNotes.length}件`);
          shouldOpenVault = true;
        }
      }

      if (syncToastParts.length > 0) {
        showFamilyToast(
          {
            type: 'success',
            message: `👨‍👩‍👦 家族共有データを取り込みました！（${syncToastParts.join('・')}）`,
            subtext: 'カレンダーに最新スケジュールが追加・更新されました',
          },
          7000
        );
        setScheduleRefreshKey((k) => k + 1);
        setVaultRefreshKey((k) => k + 1);

        if (readSavedFamilyId()) {
          import('./firebaseSync')
            .then((mod) => mod.pushAllToCloud())
            .catch((err) => console.warn('pushAllToCloud failed:', err));
        }

        if (shouldOpenSchedule) {
          setActiveTab('schedule');
        } else if (shouldOpenVault) {
          setActiveTab('vault');
        }

        try {
          const cleanUrl = window.location.origin + window.location.pathname;
          window.history.replaceState(null, '', cleanUrl);
        } catch {
          // ignore
        }
      }
    };

    const checkAndImportFamilySync = async () => {
      // 1. 新形式 ?share=<shareId> (Firestore 一時スナップショット・必要時のみ動的ロード)
      const shareMatch = window.location.search.match(/[?&]share=([^&]+)/);
      if (shareMatch && shareMatch[1]) {
        const shareId = decodeURIComponent(shareMatch[1]).trim();
        setShareLoading(true);
        try {
          const { fetchCloudShareSnapshot } = await import('./firebaseShare');
          const snapRes = await fetchCloudShareSnapshot(shareId);
          if (cancelled) return;
          if (snapRes.success && snapRes.payload) {
            const parsedObj = parseSharePayloadObject(snapRes.payload);
            applyImportedSharedData(parsedObj);
            return;
          } else if (snapRes.reason === 'expired' || snapRes.reason === 'not-found') {
            showFamilyToast(
              {
                type: 'error',
                message: '⚠️ この共有リンクは期限切れか存在しません（7日間有効）',
                subtext: '送信元に再送信を依頼してください。',
              },
              8000
            );
            return;
          } else {
            showFamilyToast(
              {
                type: 'error',
                message: '⚠️ 共有データの読み込みに失敗しました',
                subtext: '通信状況をご確認のうえ、リンクをもう一度開いてください。',
              },
              8000
            );
            return;
          }
        } catch (err) {
          if (!cancelled) {
            console.warn('Failed to fetch cloud share snapshot:', err);
            showFamilyToast(
              {
                type: 'error',
                message: '⚠️ 共有データの読み込みに失敗しました',
                subtext: '通信状況をご確認のうえ、リンクをもう一度開いてください。',
              },
              8000
            );
          }
          return;
        } finally {
          if (!cancelled) setShareLoading(false);
        }
      }

      // 2. レガシー形式 #sync= / ?sync=
      const sharedData = parseFamilyShareUrl();
      if (sharedData) {
        applyImportedSharedData(sharedData);
      }
    };

    checkAndImportFamilySync();

    window.addEventListener('hashchange', checkAndImportFamilySync);
    window.addEventListener('popstate', checkAndImportFamilySync);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', checkAndImportFamilySync);
      window.removeEventListener('popstate', checkAndImportFamilySync);
    };
  }, [showFamilyToast]);

  // 画像インポーターモーダルのEscapeキー閉じ対応
  useEffect(() => {
    if (!isScheduleImporterOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsScheduleImporterOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isScheduleImporterOpen]);

  // タブ切り替え時は常に確実に画面最上部（ヘッダー・出発カード）へスクロール
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const raf = requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
    return () => cancelAnimationFrame(raf);
  }, [activeTab]);

  // 日付・時刻ピッカー用のRefとハンドラー (起動直後でも確実にピッカーを起動)
  const dateInputRef = useRef(null);
  const timeInputRef = useRef(null);

  const handleOpenDatePicker = useCallback(() => {
    try {
      if (dateInputRef.current && typeof dateInputRef.current.showPicker === 'function') {
        dateInputRef.current.showPicker();
      } else {
        dateInputRef.current?.focus();
      }
    } catch (_) {
      dateInputRef.current?.focus();
    }
  }, []);

  const handleOpenTimePicker = useCallback(() => {
    try {
      if (timeInputRef.current && typeof timeInputRef.current.showPicker === 'function') {
        timeInputRef.current.showPicker();
      } else {
        timeInputRef.current?.focus();
      }
    } catch (_) {
      timeInputRef.current?.focus();
    }
  }, []);
  // 自宅住所のインライン編集展開ステート
  const [isOriginEditing, setIsOriginEditing] = useState(false);

  const [quickDates, setQuickDates] = useState(() => getQuickDates());

  useEffect(() => {
    const refreshDatesIfNeeded = () => {
      if (document.visibilityState === 'visible') {
        const nextDates = getQuickDates();
        setQuickDates((prev) =>
          prev[0]?.dateStr !== nextDates[0]?.dateStr ? nextDates : prev
        );
      }
    };
    document.addEventListener('visibilitychange', refreshDatesIfNeeded);
    return () => document.removeEventListener('visibilitychange', refreshDatesIfNeeded);
  }, []);

  // 地図マーカーが毎回作り直されないよう、参照を固定したハンドラ
  const handleSelectSpot = useCallback((spot) => setSelectedSpotId(spot.id), []);

  // 非同期処理の競合対策: 最新リクエスト以外の結果は破棄する
  const routeRequestIdRef = useRef(0);
  const spotsAbortRef = useRef(null);
  const stationsRequestIdRef = useRef(0);

  // 周辺スポット検索処理
  const loadNearbySpots = useCallback(async (destGeo, destName) => {
    if (!destGeo?.lat || !destGeo?.lon) return;

    // 実行中の古い検索を中断
    if (spotsAbortRef.current) spotsAbortRef.current.abort();
    const controller = new AbortController();
    spotsAbortRef.current = controller;

    setSpotsLoading(true);
    setSpotsError('');
    setSelectedSpotId(null);
    setNearbyParkings([]);
    setNearbyConveniences([]);
    try {
      const { parkings, conveniences } = await fetchNearbySpots({
        lat: destGeo.lat,
        lon: destGeo.lon,
        destName: destName || destGeo.displayName,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setNearbyParkings(parkings);
      setNearbyConveniences(conveniences);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.warn('周辺スポット取得エラー:', err);
      setSpotsError('周辺スポットの取得中に一時的な通信エラーが発生しました。');
    } finally {
      if (spotsAbortRef.current === controller) {
        setSpotsLoading(false);
      }
    }
  }, []);

  // 会場最寄り駅検索処理（並行処理ガード付き）
  const loadNearbyStations = useCallback(async (destGeo) => {
    if (!destGeo?.lat || !destGeo?.lon) return;
    const reqId = ++stationsRequestIdRef.current;
    try {
      const stations = await fetchNearbyStations(destGeo.lat, destGeo.lon);
      if (reqId === stationsRequestIdRef.current) {
        setNearbyStations(stations);
      }
    } catch (e) {
      if (reqId === stationsRequestIdRef.current) {
        console.warn('最寄り駅取得スキップ:', e);
      }
    }
  }, []);

  // ローカルストレージへの自動保存
  useEffect(() => {
    safeSetItem(STORAGE_KEYS.ORIGIN, origin);
  }, [origin]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.PRESETS, JSON.stringify(presets));
  }, [presets]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.TRAVEL_DATE, travelDate);
  }, [travelDate]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.ARRIVAL_TIME, arrivalTime);
  }, [arrivalTime]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.BUFFER, String(bufferMinutes));
  }, [bufferMinutes]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.DESTINATION, destination);
  }, [destination]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.SELECTED_PRESET, selectedPresetId || '');
  }, [selectedPresetId]);

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.TRANSPORT_MODE, transportMode);
  }, [transportMode]);

  // 直近の解決済み座標とOSRM距離キャッシュ（日時/モード変更のみで6API再実行されるのを防止）
  const lastGeoRef = useRef({ origin: '', destination: '', originGeo: null, destGeo: null });
  const lastOsrmRef = useRef({ key: '', data: null });
  const skipNextAutoRecalcRef = useRef(false);

  const calculateRoute = useCallback(async (targetOrigin, targetDest, options = {}) => {
    const o = (targetOrigin ?? origin).trim();
    const d = (targetDest ?? destination).trim();

    const rawDate = options.travelDate ?? travelDate;
    const rawTime = options.arrivalTime ?? arrivalTime;
    const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate || '')
      ? rawDate
      : formatLocalDate(new Date());
    const effectiveTime = /^\d{2}:\d{2}$/.test(rawTime || '') ? rawTime : '09:00';
    const effectiveBuffer = options.bufferMinutes ?? bufferMinutes;
    const effectiveMode = options.transportMode ?? transportMode;

    if (!o || !d) {
      setError('出発地と目的地の両方を入力してください。');
      return;
    }

    const requestId = ++routeRequestIdRef.current;
    let timedOut = false;
    const isStale = () => timedOut || requestId !== routeRequestIdRef.current;

    setLoading(true);
    setError('');

    // セーフティガード：万一通信がハングしても最大8秒でローディングを必ず解除し以降の反映を無効化
    const safetyTimer = setTimeout(() => {
      if (requestId === routeRequestIdRef.current) {
        timedOut = true;
        setLoading(false);
        setError('ルート計算がタイムアウトしました。電波状況またはAPI設定を確認してください。');
      }
    }, 8000);

    try {
      const canReuseGeo =
        !options.forceGeo &&
        lastGeoRef.current.origin === o &&
        lastGeoRef.current.destination === d &&
        lastGeoRef.current.originGeo &&
        lastGeoRef.current.destGeo;

      let originGeo;
      let destGeo;

      if (canReuseGeo) {
        originGeo = lastGeoRef.current.originGeo;
        destGeo = lastGeoRef.current.destGeo;
      } else {
        [originGeo, destGeo] = await Promise.all([
          geocodeAddress(o),
          geocodeAddress(d),
        ]);
        if (isStale()) return;

        lastGeoRef.current = { origin: o, destination: d, originGeo, destGeo };

        if (destGeo?.candidates && destGeo.candidates.length > 0) {
          setDestinationCandidates(destGeo.candidates);
        } else {
          setDestinationCandidates([]);
        }

        // 目的地の周辺スポット（駐車場・コンビニ）および最寄り駅は座標が変わった時のみ取得
        loadNearbySpots(destGeo, d);
        loadNearbyStations(destGeo);
      }

      const routeKey = `${o}|${d}`;
      const canReuseOsrm = lastOsrmRef.current.key === routeKey && lastOsrmRef.current.data;
      const osrmPromise = canReuseOsrm
        ? Promise.resolve(lastOsrmRef.current.data)
        : fetchOsrmRoute(originGeo, destGeo).then((res) => {
            lastOsrmRef.current = { key: routeKey, data: res };
            return res;
          });

      // Google Maps APIキーがある場合：アクティブなモードのAPIのみ呼び出し、不要な二重課金を防止
      const gKey = getSavedGoogleMapsApiKey();
      let transitData = null;
      let googleDriveData = null;

      if (gKey) {
        const targetArr = subtractMinutesFromTime(effectiveTime, effectiveBuffer) || {
          hours: 9,
          minutes: 0,
          dayOffset: 0,
        };
        const [y, m, day] = effectiveDate.split('-').map(Number);
        const arrDate = new Date(
          y,
          (m || 1) - 1,
          day || 1,
          targetArr.hours,
          targetArr.minutes,
          0
        );
        if (targetArr.dayOffset < 0) {
          arrDate.setDate(arrDate.getDate() + targetArr.dayOffset);
        }

        if (effectiveMode === 'car') {
          googleDriveData = await fetchGoogleDrivingRouteWithTraffic({
            origin: o,
            destination: d,
            originCoords: originGeo?.lat != null && originGeo?.lon != null ? { lat: originGeo.lat, lon: originGeo.lon } : null,
            destCoords: destGeo?.lat != null && destGeo?.lon != null ? { lat: destGeo.lat, lon: destGeo.lon } : null,
            arrivalDate: arrDate,
            apiKey: gKey,
          }).catch((gDriveErr) => {
            console.warn('Google Driving Traffic API error or fallback to OSRM:', gDriveErr);
            return null;
          });
        } else if (effectiveMode === 'train') {
          transitData = await fetchGoogleTransitRoute({
            origin: o,
            destination: d,
            originCoords: originGeo?.lat != null && originGeo?.lon != null ? { lat: originGeo.lat, lon: originGeo.lon } : null,
            destCoords: destGeo?.lat != null && destGeo?.lon != null ? { lat: destGeo.lat, lon: destGeo.lon } : null,
            arrivalDate: arrDate,
            apiKey: gKey,
          }).catch((tErr) => {
            console.warn('Google Transit API error or fallback:', tErr);
            return null;
          });
        }
      }

      const osrm = await osrmPromise;
      if (isStale()) return;

      if (effectiveMode === 'car' || !canReuseGeo) {
        if (googleDriveData) {
          setRouteResult({
            originGeo,
            destGeo,
            baseDurationMinutes: googleDriveData.minMinutes,
            maxDurationMinutes: googleDriveData.maxMinutes,
            distanceKm: googleDriveData.distanceKm,
            geometry: googleDriveData.geometry || osrm.geometry,
            isGoogleRealtime: true,
            calculatedAt: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
          });
        } else {
          setRouteResult({
            originGeo,
            destGeo,
            baseDurationMinutes: Math.max(1, Math.round(osrm.durationSeconds / 60)),
            distanceKm: (osrm.distanceMeters / 1000).toFixed(1),
            geometry: osrm.geometry,
            isGoogleRealtime: false,
            calculatedAt: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
          });
        }
      }

      if (transitData) {
        setTransitResult({
          ...transitData,
          calculatedAt: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
        });
      } else if (effectiveMode === 'train' || !canReuseGeo) {
        const distKm = parseFloat((osrm.distanceMeters / 1000).toFixed(1));
        const estimatedTransit = Math.max(15, Math.round((distKm / 28) * 60) + 10);
        setTransitResult({
          totalMinutes: estimatedTransit,
          distanceKm: distKm.toFixed(1),
          steps: [],
          transitStepsCount: 1,
          isEstimate: true,
          summary: '最寄り駅経由の標準ルート (乗換案内リンクをご活用ください)',
          calculatedAt: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
        });
      }
    } catch (err) {
      if (!isStale()) {
        setError(err.message || 'ルート計算中にエラーが発生しました。');
      }
    } finally {
      clearTimeout(safetyTimer);
      if (!isStale()) {
        setLoading(false);
      }
    }
  }, [origin, destination, transportMode, travelDate, arrivalTime, bufferMinutes, loadNearbySpots, loadNearbyStations]);

  // 初回マウント時に、保存済みの出発地・目的地で自動計算
  useEffect(() => {
    skipNextAutoRecalcRef.current = true;
    calculateRoute(origin || DEFAULT_ORIGIN, destination || DEFAULT_DESTINATION);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 日付・集合時刻・バッファ・移動モード変更時にGoogle APIキーがあれば最新ダイヤ/渋滞情報でデバウンス再計算
  useEffect(() => {
    if (skipNextAutoRecalcRef.current) {
      skipNextAutoRecalcRef.current = false;
      return;
    }
    if (!routeResult?.destGeo || !getSavedGoogleMapsApiKey()) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate || '') || !/^\d{2}:\d{2}$/.test(arrivalTime || '')) return;

    const timer = setTimeout(() => {
      calculateRoute(origin, destination, { transportMode });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelDate, arrivalTime, bufferMinutes, transportMode]);

  // 最近利用した会場を自動記録（最大8件）
  const recordRecentVenue = useCallback((venueStr) => {
    const clean = (venueStr || '').trim();
    if (!clean || clean.length < 2) return;
    setRecentVenues((prev) => {
      const filtered = prev.filter((v) => v !== clean);
      const next = [clean, ...filtered].slice(0, 8);
      safeSetItem(STORAGE_KEYS.RECENT_VENUES, JSON.stringify(next));
      return next;
    });
  }, []);

  // 試合日程に登録されている会場 ＆ 最近検索した会場を自動抽出（プリセット重複除外）
  const autoDiscoveredVenues = useMemo(() => {
    const savedScheds = getSavedSchedules();
    const presetQueries = new Set(presets.map((p) => p.query.trim()));
    const presetNames = new Set(presets.map((p) => p.name.trim()));
    const seen = new Set();
    const list = [];

    // 1. 試合日程に登録されている会場（直近・未来優先）
    savedScheds.forEach((s) => {
      const v = (s.venue || '').trim();
      if (!v || seen.has(v) || presetQueries.has(v) || presetNames.has(v)) return;
      seen.add(v);
      list.push({ id: `sched-venue-${v}`, name: v, query: v, source: 'schedule' });
    });

    // 2. 最近検索した会場履歴
    recentVenues.forEach((v) => {
      const clean = (v || '').trim();
      if (!clean || seen.has(clean) || presetQueries.has(clean) || presetNames.has(clean)) return;
      seen.add(clean);
      list.push({ id: `recent-venue-${clean}`, name: clean, query: clean, source: 'recent' });
    });

    return list.slice(0, 8);
  }, [presets, recentVenues, scheduleRefreshKey, activeTab]);

  // 今後の試合予定件数（ボトムナビバッジ用）＆ 直近の次の予定（トップ画面1タップ計算・こどもモード用）
  const { upcomingScheduleCount, nextUpcomingEvent, upcomingActiveEvents } = useMemo(() => {
    const todayStr = formatLocalDate(new Date());
    const upcoming = getSavedSchedules().filter((s) => s.dateIso >= todayStr);
    const activeList = upcoming.filter((s) => s.title !== 'OFF' && s.category !== 'OFF');
    return {
      upcomingScheduleCount: upcoming.length,
      nextUpcomingEvent: activeList[0] || null,
      upcomingActiveEvents: activeList.slice(0, 8),
    };
  }, [scheduleRefreshKey, activeTab]);

  // 現在の目的地に一致するチーム登録の会場・駐車場ルール
  const matchedVenueDocs = useMemo(
    () => findMatchingVenueDocs(destination),
    [destination, activeTab, vaultRefreshKey]
  );

  const handleSelectPreset = (preset) => {
    setSelectedPresetId(preset.id);
    setDestination(preset.query);
    setManualDriveMinutes('');
    setManualTransitMinutes('');
    recordRecentVenue(preset.query);
    calculateRoute(origin, preset.query);
  };

  const handleApplySchedule = ({ destination: newDest, travelDate: newDate, arrivalTime: newTime, eventName }) => {
    if (newDest) {
      setDestination(newDest);
      setSelectedPresetId(null);
      recordRecentVenue(newDest);
    }
    if (newDate) {
      setTravelDate(newDate);
    }
    if (newTime) {
      setArrivalTime(newTime);
    }
    if (eventName) {
      setActiveScheduleEvent({
        title: eventName,
        dateIso: newDate || travelDate,
        meetingTime: newTime || arrivalTime,
        venue: newDest || destination,
        category: '試合',
      });
    }
    setManualDriveMinutes('');
    setManualTransitMinutes('');
    skipNextAutoRecalcRef.current = true;
    calculateRoute(origin, newDest || destination, {
      travelDate: newDate || travelDate,
      arrivalTime: newTime || arrivalTime,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectScheduleForCalculation = useCallback(
    (sched) => {
      setActiveScheduleEvent(sched);
      if (sched.venue) {
        setDestination(sched.venue);
        setSelectedPresetId(null);
        recordRecentVenue(sched.venue);
      }
      if (sched.dateIso) {
        setTravelDate(sched.dateIso);
      }
      if (sched.meetingTime) {
        setArrivalTime(sched.meetingTime);
      }
      setManualDriveMinutes('');
      setManualTransitMinutes('');
      setActiveTab('calc');
      skipNextAutoRecalcRef.current = true;
      calculateRoute(origin, sched.venue || destination, {
        travelDate: sched.dateIso || travelDate,
        arrivalTime: sched.meetingTime || arrivalTime,
      });

      // 即時スクロール＋DOM更新後の遅延スクロールで確実に最上部（ヘッダー・出発カード）に着地
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        setTimeout(() => {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
        }, 80);
      });
    },
    [origin, destination, calculateRoute, recordRecentVenue]
  );

  // 現在入力中の会場をワンタップでプリセットにピン留め追加
  const handleQuickPinCurrentVenue = () => {
    const clean = destination.trim();
    if (!clean) return;
    if (presets.some((p) => p.query === clean || p.name === clean)) return;

    // 表示名：スペースで区切られている場合（例: 「住所 施設名」）は施設名部分を優先
    const parts = clean.split(/\s+/);
    let displayName = clean;
    if (parts.length > 1) {
      const lastPart = parts[parts.length - 1];
      // 最後の部分が番地などの数字記号だけでなく施設名（2文字以上）を含んでいればそれを表示名に採用
      if (lastPart.length >= 2 && /[^\d\-\s丁目番地号]/.test(lastPart)) {
        displayName = lastPart;
      }
    }
    const shortName = displayName.length > 20 ? displayName.slice(0, 19) + '…' : displayName;

    const newItem = {
      id: `preset-${Date.now()}`,
      name: shortName,
      query: clean,
    };
    const updated = [newItem, ...presets];
    setPresets(updated);
    setSelectedPresetId(newItem.id);
  };

  const handleAddPreset = (e) => {
    e.preventDefault();
    const name = newPresetName.trim();
    const query = newPresetQuery.trim();
    if (!name || !query) return;

    const newItem = {
      id: `preset-${Date.now()}`,
      name,
      query,
    };
    const updated = [...presets, newItem];
    setPresets(updated);
    setNewPresetName('');
    setNewPresetQuery('');
    setShowAddPreset(false);
    handleSelectPreset(newItem);
  };

  const handleDeletePreset = (id, e) => {
    e.stopPropagation();
    const target = presets.find((p) => p.id === id);
    if (!window.confirm(`よく行く会場「${target?.name || 'この会場'}」を削除してもよろしいですか？`)) {
      return;
    }
    const updated = presets.filter((p) => p.id !== id);
    setPresets(updated);
    if (selectedPresetId === id) {
      setSelectedPresetId(null);
    }
  };

  const handleSaveOriginFeedback = () => {
    safeSetItem(STORAGE_KEYS.ORIGIN, origin);
    setOriginSavedToast(true);
    setTimeout(() => setOriginSavedToast(false), 1500);
  };

  // 現地到着目標時刻（集合時刻 - バッファ）
  const isArrivalTimeValid = /^\d{2}:\d{2}$/.test(arrivalTime || '');
  const targetArrivalMinusBuffer = useMemo(() => {
    return (
      subtractMinutesFromTime(arrivalTime, bufferMinutes) || {
        formatted: '--:--',
        hours: 9,
        minutes: 0,
        dayOffset: 0,
      }
    );
  }, [arrivalTime, bufferMinutes]);

  // 指定した移動日＋現地到着目安時刻（集合-バッファ）のUNIXタイムスタンプ（秒）
  const targetArrivalUnixSeconds = useMemo(() => {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(travelDate || '')
      ? travelDate
      : formatLocalDate(new Date());
    const [y, m, d] = safeDate.split('-').map(Number);
    const dt = new Date(
      y,
      (m || 1) - 1,
      d || 1,
      targetArrivalMinusBuffer.hours,
      targetArrivalMinusBuffer.minutes,
      0
    );
    if (targetArrivalMinusBuffer.dayOffset < 0) {
      dt.setDate(dt.getDate() + targetArrivalMinusBuffer.dayOffset);
    }
    const utcMs = Date.UTC(
      dt.getFullYear(),
      dt.getMonth(),
      dt.getDate(),
      dt.getHours(),
      dt.getMinutes(),
      0
    );
    return Math.floor(utcMs / 1000);
  }, [travelDate, targetArrivalMinusBuffer]);

  // --- 🚗 車モードの逆算ロジック (通常〜最大レンジ対応) ---
  const autoTraffic = getAutoTrafficInfo(
    travelDate,
    targetArrivalMinusBuffer.formatted,
    routeResult?.baseDurationMinutes || 35
  );
  const activeMultiplier = autoTraffic.multiplier;

  const parsedManualMinutes = parseInt(manualDriveMinutes, 10);
  const hasManualOverride = !Number.isNaN(parsedManualMinutes) && parsedManualMinutes > 0;

  // Googleマップ風の「通常〜最大」所要時間レンジ（Google公式予測または統計モデル）
  const driveRange = useMemo(() => {
    if (!routeResult?.baseDurationMinutes) return null;
    const baseM = routeResult.baseDurationMinutes;
    if (hasManualOverride) {
      return {
        minMinutes: parsedManualMinutes,
        maxMinutes: parsedManualMinutes,
        standardMinutes: parsedManualMinutes,
        situation: 'Googleマップ確認時間（手動入力）',
        formattedRange: formatMinutesLabel(parsedManualMinutes),
        formattedShort: formatMinutesLabel(parsedManualMinutes),
      };
    }
    // Google Maps APIキーがあり、Google Directions APIから最大渋滞予測が直接取得できている場合
    if (routeResult.isGoogleRealtime && routeResult.maxDurationMinutes) {
      return {
        minMinutes: routeResult.baseDurationMinutes,
        maxMinutes: routeResult.maxDurationMinutes,
        standardMinutes: Math.round((routeResult.baseDurationMinutes + routeResult.maxDurationMinutes) / 2),
        situation: 'Googleマップ公式渋滞予測（PESSIMISTIC最大時間）',
        formattedRange: formatDurationRange(routeResult.baseDurationMinutes, routeResult.maxDurationMinutes),
        formattedShort: formatMinutesRangeShort(routeResult.baseDurationMinutes, routeResult.maxDurationMinutes),
        isGoogleRealtime: true,
      };
    }
    return calculateDriveDurationRange(
      baseM,
      travelDate,
      targetArrivalMinusBuffer.formatted
    );
  }, [routeResult, hasManualOverride, parsedManualMinutes, travelDate, targetArrivalMinusBuffer]);

  // 最大時間（渋滞・ピーク時）想定: 遅刻厳禁の安全出発時刻
  const maxDriveMinutes = hasManualOverride
    ? parsedManualMinutes
    : driveRange?.maxMinutes || (routeResult ? Math.round(routeResult.baseDurationMinutes * activeMultiplier) : null);

  // 通常時間（スムーズ時）想定
  const minDriveMinutes = hasManualOverride
    ? parsedManualMinutes
    : driveRange?.minMinutes || (routeResult ? routeResult.baseDurationMinutes : null);

  // 推奨標準時間
  const estimatedDriveMinutes = hasManualOverride
    ? parsedManualMinutes
    : driveRange?.maxMinutes // 安全第一で最大時間をデフォルトに設定
    ? driveRange.maxMinutes
    : routeResult
    ? Math.max(1, Math.round(routeResult.baseDurationMinutes * activeMultiplier))
    : null;

  // 出発時刻: 最大渋滞想定（遅くともこの時刻）
  const latestDepartureInfo = maxDriveMinutes !== null
    ? subtractMinutesFromTime(arrivalTime, maxDriveMinutes + bufferMinutes)
    : null;

  // 出発時刻: 通常スムーズ想定
  const earliestDepartureInfo = minDriveMinutes !== null
    ? subtractMinutesFromTime(arrivalTime, minDriveMinutes + bufferMinutes)
    : null;

  // 統合された車モード出発情報 (遅くとも出発すべき安全時刻)
  const departureInfo = latestDepartureInfo;

  // 車用 Googleマップ URL
  const googleMapsNavUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    origin.trim()
  )}&destination=${encodeURIComponent(destination.trim())}&travelmode=driving`;

  const googleMapsTrafficCheckUrl = `https://www.google.com/maps/dir/${encodeURIComponent(
    origin.trim()
  )}/${encodeURIComponent(
    destination.trim()
  )}/data=!4m6!4m5!2m3!6e1!7e2!8j${targetArrivalUnixSeconds}!3e0`;

  // --- 🚃 電車モードの逆算ロジック ---
  const parsedManualTransit = parseInt(manualTransitMinutes, 10);
  const hasManualTransitOverride = !Number.isNaN(parsedManualTransit) && parsedManualTransit > 0;

  const estimatedTransitMinutes = hasManualTransitOverride
    ? parsedManualTransit
    : transitResult?.totalMinutes
    ? transitResult.totalMinutes
    : routeResult
    ? Math.max(15, Math.round(routeResult.baseDurationMinutes * 1.15))
    : null;

  const totalTransitLeadMinutes = estimatedTransitMinutes !== null
    ? estimatedTransitMinutes + bufferMinutes
    : null;

  const transitDepartureInfo = totalTransitLeadMinutes !== null
    ? subtractMinutesFromTime(arrivalTime, totalTransitLeadMinutes)
    : null;

  // 電車用 URL (Yahoo!乗換案内 & Google Maps)
  const yahooTransitUrl = buildYahooTransitUrl(
    origin,
    destination,
    travelDate,
    isArrivalTimeValid ? targetArrivalMinusBuffer.formatted : '09:00'
  );

  const googleMapsTransitCheckUrl = buildGoogleTransitUrl(
    origin,
    destination,
    targetArrivalUnixSeconds
  );

  const googleMapsTransitNavUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    origin.trim()
  )}&destination=${encodeURIComponent(destination.trim())}&travelmode=transit`;

  // 現在アクティブなモードに基づく統合情報
  const isTrainMode = transportMode === 'train';
  const activeDepartureInfo = isTrainMode ? transitDepartureInfo : departureInfo;
  const activeEstimatedMinutes = isTrainMode ? estimatedTransitMinutes : estimatedDriveMinutes;

  const formattedDateLabel = formatJapaneseDateLabel(travelDate);

  // 当日のライブカウントダウンバッジ（1分更新）
  const todayCountdownBadge = useMemo(() => {
    const now = new Date(nowTick);
    if (travelDate !== formatLocalDate(now) || !activeDepartureInfo?.formatted) return null;
    const [dh, dm] = activeDepartureInfo.formatted.split(':').map(Number);
    if (Number.isNaN(dh) || Number.isNaN(dm)) return null;
    const depDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), dh, dm, 0);
    if (activeDepartureInfo.dayOffset < 0) {
      depDate.setDate(depDate.getDate() + activeDepartureInfo.dayOffset);
    }
    const diffMin = Math.ceil((depDate.getTime() - now.getTime()) / 60000);
    if (diffMin <= 0) {
      return { text: '🚀 出発時間です！気をつけて行ってらっしゃい', urgent: true };
    }
    if (diffMin <= 30) {
      return { text: `🔥 あと ${diffMin}分で出発！もうすぐです`, urgent: true };
    }
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    const label = h > 0 ? (m > 0 ? `${h}時間${m}分` : `${h}時間`) : `${m}分`;
    return { text: `⏰ あと ${label}で出発！`, urgent: false };
  }, [travelDate, activeDepartureInfo, nowTick]);

  // 選択中の試合がある場合、キックオフ2時間30分前の時刻を算出
  const activeMatchKoMinus150 = useMemo(() => {
    if (!activeScheduleEvent?.kickoffTime) return null;
    const res = subtractMinutesFromTime(activeScheduleEvent.kickoffTime, 150);
    return res ? res.formatted : null;
  }, [activeScheduleEvent]);

  // 📤 1試合分の送迎・出発予定テキストを組み立て（家族・相乗り連絡用）
  const buildSingleDepartureShareText = useCallback(() => {
    const depStr = activeDepartureInfo ? activeDepartureInfo.formatted : '--:--';
    const arrStr = targetArrivalMinusBuffer.formatted;
    const modeLabel = isTrainMode ? '🚃 電車移動' : '🚗 車送迎';
    const matchHeader = activeScheduleEvent
      ? `⚽ 【${activeScheduleEvent.category || '試合'}】${activeScheduleEvent.title}\n`
      : '';
    const koInfo = activeScheduleEvent?.kickoffTime ? ` / ${activeScheduleEvent.kickoffTime} KO` : '';
    const durInfo = isTrainMode
      ? `約${activeEstimatedMinutes || '--'}分`
      : driveRange
      ? `${driveRange.formattedShort}${routeResult?.distanceKm ? ` (約${routeResult.distanceKm}km)` : ''}`
      : `約${activeEstimatedMinutes || '--'}分`;
    const mapUrl = isTrainMode ? googleMapsTransitNavUrl : googleMapsNavUrl;

    return [
      `📣 サッカー送迎・出発予定 (${modeLabel})`,
      `${matchHeader}📅 ${formattedDateLabel}`,
      `🏠 ${depStr} 自宅出発${!isTrainMode ? '（渋滞考慮・遅くとも）' : ''}`,
      `🏟️ ${arrStr} 現地到着目安（${arrivalTime}集合${koInfo}）`,
      `📍 会場: ${destination}`,
      `⏱️ 所要目安: ${durInfo}`,
      `🗺️ ルート: ${mapUrl}`,
    ].join('\n');
  }, [
    activeDepartureInfo,
    targetArrivalMinusBuffer.formatted,
    isTrainMode,
    activeScheduleEvent,
    formattedDateLabel,
    arrivalTime,
    destination,
    activeEstimatedMinutes,
    driveRange,
    routeResult?.distanceKm,
    googleMapsTransitNavUrl,
    googleMapsNavUrl,
  ]);

  // 📤 この送迎予定をLINEで送る
  const handleSendSingleDepartureToLine = useCallback(() => {
    openLineShare(buildSingleDepartureShareText());
  }, [buildSingleDepartureShareText]);

  // 📋 この送迎予定テキストをコピー
  const handleCopySingleDeparture = useCallback(async () => {
    const text = buildSingleDepartureShareText();
    try {
      await navigator.clipboard.writeText(text);
      setSingleShareCopied(true);
      setTimeout(() => setSingleShareCopied(false), 2500);
    } catch (_) {
      window.prompt('以下の送迎予定テキストをコピーしてください:', text);
    }
  }, [buildSingleDepartureShareText]);

  if (kidsMode) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-start">
        <div className="w-full max-w-md bg-slate-50 min-h-screen shadow-xl flex flex-col">
          <ErrorBoundary compact>
            <Suspense fallback={<LazyTabFallback />}>
              <KidsModeView
                activeEvent={activeScheduleEvent || upcomingActiveEvents[0] || null}
                upcomingEvents={upcomingActiveEvents}
                onSelectEvent={handleSelectScheduleForCalculation}
                departureInfo={activeDepartureInfo}
                arrivalTime={targetArrivalMinusBuffer.formatted}
                meetingTime={arrivalTime}
                travelDate={travelDate}
                formattedDateLabel={formattedDateLabel}
                destination={destination}
                isTrainMode={isTrainMode}
                onChangeTransportMode={setTransportMode}
                estimatedMinutes={activeEstimatedMinutes}
                nearbyStations={nearbyStations}
                googleMapsUrl={isTrainMode ? googleMapsTransitNavUrl : googleMapsNavUrl}
                loading={loading}
                destCoords={
                  routeResult?.destGeo?.lat != null && routeResult?.destGeo?.lon != null
                    ? { lat: routeResult.destGeo.lat, lon: routeResult.destGeo.lon }
                    : routeResult?.destCoords || null
                }
                onExitKidsMode={() => handleToggleKidsMode(false)}
                onOpenImageImporter={() => setIsScheduleImporterOpen(true)}
                onShareLine={handleSendSingleDepartureToLine}
              />
            </Suspense>
          </ErrorBoundary>

          {isScheduleImporterOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="schedule-importer-modal-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsScheduleImporterOpen(false);
              }}
              className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
            >
              <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 id="schedule-importer-modal-title" className="text-sm font-black text-slate-900 leading-tight">
                        予定表の画像から取り込み
                      </h3>
                      <p className="text-[10px] font-bold text-slate-500">
                        LINEのスクショや写真をアップロード（複数枚OK）
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsScheduleImporterOpen(false)}
                    aria-label="閉じる"
                    className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 font-bold transition"
                    title="閉じる"
                  >
                    ✕
                  </button>
                </div>

                <ErrorBoundary compact>
                  <Suspense fallback={<LazyTabFallback />}>
                    <ScheduleImageImporter
                      isOpen={true}
                      hideHeader={true}
                      onToggleOpen={() => setIsScheduleImporterOpen((p) => !p)}
                      onApplySchedule={(payload) => {
                        handleApplySchedule(payload);
                        setIsScheduleImporterOpen(false);
                      }}
                      onSaveToSchedules={() => {
                        handleSchedulesChanged();
                      }}
                    />
                  </Suspense>
                </ErrorBoundary>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-start pb-12">
      {/* スマホ幅コンテナ */}
      <div className="w-full max-w-md bg-slate-50 min-h-screen shadow-xl flex flex-col">
        {/* スリムヘッダー (スマホのノッチ・カメラ・Dynamic Island・ステータスバーを確実に回避するセーフエリア対応) */}
        <header
          style={{
            paddingTop: 'max(env(safe-area-inset-top, 0px) + 16px, 20px)',
          }}
          className={`text-white px-4 pb-3.5 shadow-md sticky top-0 z-30 transition-colors duration-300 ${
            isTrainMode
              ? 'bg-gradient-to-r from-indigo-800 to-indigo-600'
              : 'bg-gradient-to-r from-emerald-700 to-emerald-600'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shadow-inner shrink-0">
                <span className="text-lg" role="img" aria-label="icon">
                  {isTrainMode ? '🚃' : '⚽'}
                </span>
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-extrabold tracking-tight leading-tight truncate">
                  サッカー送迎 家を出る時間ナビ
                </h1>
                <p className={`text-[10px] font-medium truncate ${isTrainMode ? 'text-indigo-200' : 'text-emerald-100'}`}>
                  {isTrainMode ? '電車で行くときの出発時間を計算' : '車で行くときの出発時間を計算'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleKidsMode(true)}
                className="px-2.5 py-1.5 rounded-xl bg-amber-400/95 hover:bg-amber-300 active:scale-95 text-slate-950 transition flex items-center gap-1 text-[11px] font-black shadow-sm"
                title="選手モード（3ステップかんたん表示）"
              >
                <span>⚽ 選手</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(true)}
                aria-label="設定を開く"
                className="relative px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white transition flex items-center gap-1 text-[11px] font-bold shadow-sm"
                title="設定・家族同期・地図設定"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>設定</span>
                {(familyId || gmapsApiKey) && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-300 ring-2 ring-emerald-700"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        </header>

        <main
          style={{
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 6.5rem)',
          }}
          className="flex-1 px-4 py-3.5 space-y-3.5"
        >
          {/* ☁️ 共有リンク読込中インジケーター */}
          {shareLoading && (
            <div
              role="status"
              className="bg-white text-emerald-900 rounded-2xl p-3.5 shadow-md flex items-center gap-3 border border-emerald-200"
            >
              <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
              <div className="text-xs font-extrabold">
                共有リンクの予定データを読み込み中...
              </div>
            </div>
          )}

          {/* 👨‍👩‍👦 家族同期・ストレージ通知トーストバナー */}
          {familySyncToast && (() => {
            const toastObj =
              typeof familySyncToast === 'string'
                ? { type: 'success', message: familySyncToast, subtext: 'カレンダーに最新スケジュールが追加・更新されました' }
                : familySyncToast;
            const isError = toastObj.type === 'error';
            return (
              <div
                role={isError ? 'alert' : 'status'}
                className={`text-white rounded-2xl p-4 shadow-lg flex items-center justify-between gap-3 border ${
                  isError
                    ? 'bg-gradient-to-r from-rose-600 to-amber-600 border-rose-400'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 border-emerald-400'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    {isError ? (
                      <AlertCircle className="w-5 h-5 text-white" />
                    ) : (
                      <Check className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-black">{toastObj.message}</div>
                    {toastObj.subtext && (
                      <div className={`text-[10px] font-medium ${isError ? 'text-rose-100' : 'text-emerald-100'}`}>
                        {toastObj.subtext}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => showFamilyToast(null)}
                  aria-label="通知を閉じる"
                  className="text-white/80 hover:text-white text-xs font-bold p-1 shrink-0"
                >
                  ✕
                </button>
              </div>
            );
          })()}

          {/* ==================== タブ 1: 逆算ナビ ==================== */}
          {activeTab === 'calc' && (
            <>
              {/* 🚗 車 / 🚃 電車 移動手段モードセレクター */}
              <div
                data-testid="transport-mode-selector"
                className="bg-slate-200/90 p-1 rounded-2xl flex items-center gap-1 shadow-inner border border-slate-300/60"
              >
                <button
                  type="button"
                  data-testid="mode-select-car"
                  onClick={() => setTransportMode('car')}
                  className={`flex-1 py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition active:scale-95 ${
                    !isTrainMode
                      ? 'bg-emerald-700 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Car className="w-4 h-4" />
                  <span>🚗 車で送迎</span>
                </button>
                <button
                  type="button"
                  data-testid="mode-select-train"
                  onClick={() => setTransportMode('train')}
                  className={`flex-1 py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition active:scale-95 ${
                    isTrainMode
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Train className="w-4 h-4" />
                  <span>🚃 電車で行く</span>
                </button>
              </div>

              {/* ⚽ 次の予定（1タップ計算）＆ 📷 画像から予定追加 クイックバー */}
              <div className="bg-white rounded-2xl p-2.5 shadow-sm border border-slate-200/90 space-y-2">
                {nextUpcomingEvent ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                          ⚽ 次の予定
                        </span>
                        <span className="text-[11px] font-extrabold text-slate-700">
                          {nextUpcomingEvent.dateLabel || nextUpcomingEvent.dateIso}
                        </span>
                        {nextUpcomingEvent.meetingTime && (
                          <span className="text-[10px] font-black text-emerald-700">
                            {nextUpcomingEvent.meetingTime}集合
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-black text-slate-900 truncate mt-0.5">
                        {nextUpcomingEvent.title}
                        {nextUpcomingEvent.venue ? ` @ ${nextUpcomingEvent.venue}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectScheduleForCalculation(nextUpcomingEvent)}
                      className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-[11px] px-3 py-2 rounded-xl shadow-xs shrink-0 flex items-center gap-1 transition"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>1タップ計算</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] font-bold text-slate-500 px-0.5">
                    📅 次の予定がまだありません。日程表スクショから追加できます
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsScheduleImporterOpen(true)}
                    className="flex-1 bg-emerald-50 hover:bg-emerald-100 active:scale-[0.99] text-emerald-900 border border-emerald-200 font-black text-xs py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-600" />
                    <span>📷 画像から予定追加</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleKidsMode(true)}
                    className="bg-amber-400/95 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-xs py-2 px-3 rounded-xl shrink-0 shadow-xs transition"
                  >
                    ⚽ 選手モード
                  </button>
                  {nextUpcomingEvent && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedule')}
                      className="bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 font-extrabold text-xs py-2 px-2.5 rounded-xl shrink-0 transition"
                    >
                      全{upcomingScheduleCount}件
                    </button>
                  )}
                </div>
              </div>

              {/* ⚽ 試合日程から選択中の試合バナー（どの試合を計算中か一目で把握＆KO 2.5h前切替） */}
              {activeScheduleEvent && (
                <div className="bg-white rounded-2xl p-3 shadow-sm border-2 border-emerald-500/80 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                          ⚽ 選択中の試合
                        </span>
                        {activeScheduleEvent.category && (
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                              (CATEGORY_COLORS[activeScheduleEvent.category] || CATEGORY_COLORS.その他).badge
                            }`}
                          >
                            {activeScheduleEvent.category}
                          </span>
                        )}
                        <span className="text-[11px] font-extrabold text-slate-600">
                          {activeScheduleEvent.dateLabel || activeScheduleEvent.dateIso}
                        </span>
                      </div>
                      <div className="text-sm font-black text-slate-900 truncate mt-1">
                        {activeScheduleEvent.title}
                      </div>
                      {activeScheduleEvent.notes && !activeScheduleEvent.notes.startsWith('読み取り元:') && (
                        <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5 mt-1 truncate">
                          📝 {activeScheduleEvent.notes}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveScheduleEvent(null)}
                      className="p-1 text-slate-400 hover:text-slate-600 rounded-lg shrink-0"
                      title="試合選択を解除"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* キックオフ時刻がある場合: 集合時刻基準 vs KO 2.5時間前到着基準 のワンタップ切替 */}
                  {activeScheduleEvent.kickoffTime && activeMatchKoMinus150 && (
                    <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                      <span className="text-[10px] font-extrabold text-slate-500">
                        到着目標の基準 ({activeScheduleEvent.kickoffTime} KO):
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const newTime = activeScheduleEvent.meetingTime || '09:00';
                            setArrivalTime(newTime);
                            if (bufferMinutes === 0) setBufferMinutes(15);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                            arrivalTime === activeScheduleEvent.meetingTime
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          🕒 集合 {activeScheduleEvent.meetingTime}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const newTime = activeMatchKoMinus150;
                            setArrivalTime(newTime);
                            setBufferMinutes(0);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                            arrivalTime === activeMatchKoMinus150 && bufferMinutes === 0
                              ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                              : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          ⚡ KO 2.5h前 ({activeMatchKoMinus150}着)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 1. 最重要: 出発時刻 逆算結果カード */}
              <section
                aria-label="出発時刻の逆算結果"
                className={`text-white rounded-3xl p-5 shadow-lg relative overflow-hidden transition-all duration-300 ${
                  isTrainMode
                    ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900'
                    : 'bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900'
                }`}
              >
                {/* ⏰ 当日ライブカウントダウンバッジ */}
                {todayCountdownBadge && (
                  <div
                    className={`mb-2.5 px-3 py-1.5 rounded-xl text-xs font-black flex items-center justify-center shadow-sm ${
                      todayCountdownBadge.urgent
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/15 text-amber-200 border border-white/20'
                    }`}
                  >
                    {todayCountdownBadge.text}
                  </div>
                )}

                <div
                  className={`flex items-center justify-between text-xs font-bold mb-1 ${
                    isTrainMode ? 'text-indigo-200' : 'text-emerald-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <Calendar className={`w-3.5 h-3.5 shrink-0 ${isTrainMode ? 'text-indigo-300' : 'text-emerald-300'}`} />
                    <span data-testid="summary-date-label">{formattedDateLabel}</span>
                    <span>
                      {arrivalTime}目標{bufferMinutes > 0 ? `（${bufferMinutes}分前着）` : '（バッファ0分）'}
                    </span>
                  </span>
                  {routeResult && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] shrink-0 border ${
                        isTrainMode
                          ? 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60'
                          : 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                      }`}
                    >
                      {isTrainMode ? '🚃 電車ルート' : `約 ${routeResult.distanceKm} km`}
                    </span>
                  )}
                </div>

                {loading ? (
                  <div className="py-6 flex flex-col items-center justify-center space-y-2">
                    <div
                      className={`w-8 h-8 border-4 border-t-transparent rounded-full animate-spin ${
                        isTrainMode ? 'border-indigo-300' : 'border-emerald-300'
                      }`}
                    />
                    <p className={`text-sm font-bold ${isTrainMode ? 'text-indigo-100' : 'text-emerald-100'}`}>
                      {isTrainMode ? '最寄り駅と電車ルートを計算中...' : '最適ルートと所要時間を計算中...'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        routeRequestIdRef.current += 1;
                        setLoading(false);
                        setError('計算を一時停止しました。「再計算」ボタンで再試行できます。');
                      }}
                      className="mt-2 px-3 py-1 bg-white/10 hover:bg-white/20 active:scale-95 rounded-lg text-[11px] text-white/80 font-bold transition"
                    >
                      遅い場合はスキップ
                    </button>
                  </div>
                ) : activeDepartureInfo ? (
                  <div className="mt-2">
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-bold tracking-wider ${
                          isTrainMode ? 'text-indigo-200' : 'text-emerald-200'
                        }`}
                      >
                        {isTrainMode
                          ? 'おすすめの自宅出発時刻'
                          : '遅くともこの時刻に出発（最大混雑想定）'}
                      </span>
                      <span className="text-[11px] font-bold text-amber-200/90 truncate ml-2">
                        {isTrainMode
                          ? hasManualTransitOverride
                            ? '乗換案内確認時間を反映中'
                            : transitResult?.summary || '電車・徒歩移動'
                          : hasManualOverride
                          ? 'Googleマップ確認時間を反映中'
                          : driveRange?.situation || autoTraffic.reason}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 my-1">
                      <span
                        id="departure-time-display"
                        data-testid="departure-time-display"
                        className="text-5xl font-black tracking-tight text-amber-300 drop-shadow-sm"
                      >
                        {activeDepartureInfo.formatted}
                      </span>
                      <span className="text-base sm:text-lg font-extrabold text-white">
                        に出発してください
                      </span>
                    </div>
                    {activeDepartureInfo.dayOffset < 0 && (
                      <p className="text-xs text-amber-200 font-bold">※前日の出発時刻です</p>
                    )}

                    {/* 🚗 Googleマップ風 所要時間レンジ ＆ 出発目安インフォバー */}
                    {!isTrainMode && driveRange && (
                      <div className="mt-2.5 bg-black/30 backdrop-blur-sm border border-white/20 rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-2.5 shadow-sm">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                            <Car className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-amber-300 flex items-center gap-1.5 flex-wrap">
                              <span>{driveRange.formattedRange}</span>
                              {routeResult?.distanceKm && (
                                <span className="text-slate-300 text-[11px] font-normal">
                                  ({routeResult.distanceKm} km)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-200 truncate mt-0.5">
                              出発目安:{' '}
                              <strong className="text-white">
                                {earliestDepartureInfo && earliestDepartureInfo.formatted !== latestDepartureInfo.formatted
                                  ? `${latestDepartureInfo.formatted} 〜 ${earliestDepartureInfo.formatted} 頃`
                                  : `${activeDepartureInfo.formatted} 頃`}
                              </strong>
                              <span className="text-amber-200/90 ml-1">
                                （遅くとも {latestDepartureInfo.formatted} 発）
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-bold bg-amber-400 text-slate-950 shrink-0 whitespace-nowrap shadow-xs">
                          {driveRange.isGoogleRealtime ? 'こみ具合をみて計算' : '余裕をみて計算'}
                        </span>
                      </div>
                    )}

                    {/* 電車モード時の最寄り駅クイックインフォ */}
                    {isTrainMode && nearbyStations.length > 0 && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-indigo-100 font-bold">
                        <span className="bg-indigo-500/30 px-2 py-0.5 rounded-md border border-indigo-400/30">
                          🚉 会場最寄り駅: <strong>{nearbyStations[0].name}</strong> (徒歩約{nearbyStations[0].walkMinutes}分)
                        </span>
                      </div>
                    )}

                    {/* 内訳バッジ */}
                    <div className="mt-3 pt-3 border-t border-white/15 grid grid-cols-3 gap-2 text-center">
                      <div className="bg-white/10 rounded-xl p-2">
                        <div className={`text-[10px] ${isTrainMode ? 'text-indigo-200' : 'text-emerald-200'}`}>
                          {isTrainMode
                            ? hasManualTransitOverride
                              ? '電車の時間（指定）'
                              : '電車の時間（めやす）'
                            : hasManualOverride
                            ? '車の時間（指定）'
                            : '車の時間（めやす）'}
                        </div>
                        <div
                          id="drive-duration-display"
                          data-testid="drive-duration-display"
                          className="text-xs sm:text-sm font-extrabold text-white truncate"
                        >
                          {isTrainMode
                            ? `約${activeEstimatedMinutes}分`
                            : driveRange
                            ? driveRange.formattedShort
                            : `約${activeEstimatedMinutes}分`}
                        </div>
                      </div>
                      <div className="bg-white/10 rounded-xl p-2">
                        <div className={`text-[10px] ${isTrainMode ? 'text-indigo-200' : 'text-emerald-200'}`}>
                          {isTrainMode ? '駅徒歩・余裕' : '早めにつく余裕'}
                        </div>
                        <div className="text-base font-extrabold text-white">
                          +{bufferMinutes}分
                        </div>
                      </div>
                      <div className="bg-white/10 rounded-xl p-2">
                        <div className={`text-[10px] ${isTrainMode ? 'text-indigo-200' : 'text-emerald-200'}`}>つく時間</div>
                        <div
                          className={`text-base font-extrabold ${
                            isTrainMode ? 'text-indigo-300' : 'text-emerald-300'
                          }`}
                        >
                          {targetArrivalMinusBuffer.formatted}
                        </div>
                      </div>
                    </div>

                    {/* 電車モード: Google Transit 詳細ステップアコーディオン */}
                    {isTrainMode && transitResult?.steps && transitResult.steps.length > 0 && (
                      <div className="mt-3 bg-white/10 rounded-2xl p-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setShowTransitDetails(!showTransitDetails)}
                          className="w-full flex items-center justify-between text-indigo-200 font-bold hover:text-white"
                        >
                          <span className="flex items-center gap-1.5">
                            <Train className="w-3.5 h-3.5" />
                            <span>乗換ルート詳細 ({transitResult.steps.length}区間)</span>
                            {transitResult.fare && <span className="text-amber-300 font-black">({transitResult.fare})</span>}
                          </span>
                          {showTransitDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>

                        {showTransitDetails && (
                          <div className="mt-2.5 pt-2.5 border-t border-white/15 space-y-2">
                            {transitResult.steps.map((st, idx) => (
                              <div key={st.id || idx} className="flex items-start gap-2 text-slate-100">
                                <div className="mt-0.5 shrink-0">
                                  {st.isTransit ? (
                                    <span className="w-5 h-5 rounded bg-indigo-500 text-white flex items-center justify-center text-[10px] font-black">
                                      電
                                    </span>
                                  ) : (
                                    <span className="w-5 h-5 rounded bg-slate-500/80 text-white flex items-center justify-center text-[10px] font-black">
                                      歩
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 leading-snug">
                                  {st.isTransit ? (
                                    <div>
                                      <div className="font-extrabold text-amber-200 text-xs">
                                        {st.lineName} {st.headsign ? `(${st.headsign}方面)` : ''}
                                      </div>
                                      <div className="text-[11px] text-indigo-100">
                                        {st.departureStop} 発 ➔ {st.arrivalStop} 着
                                        {st.numStops > 0 && ` (${st.numStops}駅)`} • 約{st.durationMinutes}分
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-200">
                                      <span>{st.instructions || '徒歩移動'}</span>
                                      <span className="ml-1 text-slate-300">({st.durationText})</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-5 text-center text-white/80 text-sm">
                    目的地を入力して「ルート・出発時間を計算」を押してください
                  </div>
                )}

                {/* エラー表示 */}
                {error && (
                  <div className="mt-3 bg-rose-500/95 text-white text-xs font-bold p-3 rounded-xl flex items-start gap-2 shadow">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {/* 連携ボタン群（主役2ボタン＋「その他の操作」折りたたみ） */}
                <div className="mt-4 space-y-2">
                  {/* 主役1: 📤 この予定をLINEで送る */}
                  {activeDepartureInfo && (
                    <button
                      type="button"
                      onClick={handleSendSingleDepartureToLine}
                      className="w-full bg-[#06C755] hover:bg-[#05b34c] active:scale-[0.99] text-white font-black py-3 px-4 rounded-2xl shadow-md flex items-center justify-center gap-2 transition text-sm"
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>この予定をLINEで送る</span>
                    </button>
                  )}

                  {/* 主役2: 🟡 Googleマップでナビを開始 */}
                  <a
                    id="google-maps-nav-btn"
                    data-testid="google-maps-nav-btn"
                    href={isTrainMode ? googleMapsTransitNavUrl : googleMapsNavUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-black py-3 px-4 rounded-2xl shadow-md flex items-center justify-center gap-2 transition text-sm"
                  >
                    <Navigation className="w-4 h-4 fill-slate-950" />
                    <span>{isTrainMode ? 'Googleマップで乗換ナビを開始' : 'Googleマップでナビを開始'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </a>

                  {/* その他の操作（折りたたみ） */}
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowMoreActions((prev) => !prev)}
                      className="w-full py-1.5 text-xs font-bold text-white/85 hover:text-white flex items-center justify-center gap-1 transition"
                    >
                      <span>{showMoreActions ? 'その他の操作を閉じる ▴' : 'その他の操作 ▾'}</span>
                    </button>

                    {showMoreActions && (
                      <div className="mt-2 space-y-2">
                        {activeDepartureInfo && (
                          <button
                            type="button"
                            onClick={handleCopySingleDeparture}
                            className="w-full bg-white/15 hover:bg-white/25 active:scale-[0.99] text-white font-extrabold py-2.5 px-3.5 rounded-2xl border border-white/25 flex items-center justify-center gap-1.5 transition text-xs"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{singleShareCopied ? '✓ 文章をコピーしました' : '文章をコピーする'}</span>
                          </button>
                        )}

                        {isTrainMode ? (
                          <a
                            id="yahoo-transit-btn"
                            data-testid="yahoo-transit-btn"
                            href={yahooTransitUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full bg-white hover:bg-indigo-50 active:scale-[0.99] text-indigo-950 font-black py-2.5 px-3.5 rounded-2xl shadow-md flex items-center justify-between transition text-xs border border-indigo-200"
                          >
                            <div className="flex items-center gap-2 text-left">
                              <div className="w-6 h-6 rounded-lg bg-red-100 text-red-600 flex items-center justify-center font-black text-xs shrink-0">
                                Y!
                              </div>
                              <div className="text-xs font-black text-slate-900">
                                Yahoo!乗換案内で「{formattedDateLabel} {targetArrivalMinusBuffer.formatted}着」を調べる
                              </div>
                            </div>
                            <ExternalLink className="w-4 h-4 text-indigo-700 shrink-0 ml-1" />
                          </a>
                        ) : (
                          <a
                            id="google-maps-traffic-btn"
                            data-testid="google-maps-traffic-btn"
                            href={googleMapsTrafficCheckUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full bg-white hover:bg-emerald-50 active:scale-[0.99] text-emerald-950 font-black py-2.5 px-3.5 rounded-2xl shadow-md flex items-center justify-between transition text-xs border border-emerald-200"
                          >
                            <div className="flex items-center gap-2 text-left">
                              <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <Clock className="w-3.5 h-3.5" />
                              </div>
                              <div className="text-xs font-black text-slate-900">
                                Googleマップで「{formattedDateLabel} {targetArrivalMinusBuffer.formatted}着」の渋滞予測を見る
                              </div>
                            </div>
                            <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0 ml-1" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* 📸 日程表画像から一発逆算（AI解析） */}
              <ErrorBoundary compact>
                <Suspense fallback={<LazyTabFallback />}>
                  <ScheduleImageImporter
                    onApplySchedule={handleApplySchedule}
                    onSaveToSchedules={handleSchedulesChanged}
                  />
                </Suspense>
              </ErrorBoundary>

              {/* 2. 目的地 ＆ 集合日時 入力フォーム */}
              <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/80 space-y-4">
                {/* 目的地入力 */}
                <div>
                  <label htmlFor="destination-input" className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5 mb-1.5">
                    <MapPin className="w-4 h-4 text-emerald-600" />
                    <span>目的地・会場（キーワード検索・候補選択）</span>
                  </label>
                  <PlaceAutocompleteInput
                    id="destination-input"
                    testId="destination-input"
                    value={destination}
                    onChange={(val) => {
                      setDestination(val);
                      setSelectedPresetId(null);
                    }}
                    onSelectSuggestion={(item) => {
                      setDestination(item.fullQuery);
                      setSelectedPresetId(null);
                      setManualDriveMinutes('');
                      setManualTransitMinutes('');
                      const lat = item.lat ?? item.coords?.lat;
                      const lon = item.lon ?? item.coords?.lon;
                      if (lat != null && lon != null) {
                        saveCachedCoords(item.fullQuery, { lat, lon });
                      }
                      recordRecentVenue(item.title || item.fullQuery);
                      calculateRoute(origin, item.fullQuery);
                    }}
                    placeholder="会場名・公園名・学校名を入力（例: 西武台第2グラウンド、埼スタ）"
                    className="bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900"
                    ringColorClass="focus:ring-emerald-500"
                  />

                  {destinationCandidates && destinationCandidates.length > 0 && (
                    <div className="mt-2 p-2.5 bg-emerald-50/80 border border-emerald-200/90 rounded-2xl space-y-1.5">
                      <div className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1">
                        <span>🏟️ 会場候補（もしかして？タップで切替）:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {destinationCandidates.map((c, idx) => (
                          <button
                            key={`${c.name}-${idx}`}
                            type="button"
                            onClick={() => {
                              setDestination(c.name);
                              setSelectedPresetId(null);
                              setManualDriveMinutes('');
                              setManualTransitMinutes('');
                              if (c.lat && c.lon) {
                                saveCachedCoords(c.name, { lat: c.lat, lon: c.lon });
                              }
                              recordRecentVenue(c.name);
                              calculateRoute(origin, c.name);
                            }}
                            className="text-xs bg-white hover:bg-emerald-100 text-slate-800 font-bold px-2.5 py-1.5 rounded-xl border border-emerald-300 shadow-sm transition active:scale-95 text-left"
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 📌 チーム登録の会場・駐車場ルール 自動通知バナー */}
                  {matchedVenueDocs.length > 0 && (
                    <div className="mt-2.5 p-3 bg-amber-50 border-2 border-amber-300/90 rounded-2xl space-y-1.5 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                          <span>📌 チーム登録の会場・駐車場ルールあり（{matchedVenueDocs[0].title}）</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('vault')}
                          className="text-[11px] font-black text-white bg-amber-600 hover:bg-amber-700 px-2.5 py-1 rounded-lg shrink-0 transition active:scale-95"
                        >
                          詳細・PDFを見る ➔
                        </button>
                      </div>
                      <p className="text-xs font-bold text-amber-900 leading-relaxed">
                        {matchedVenueDocs[0].parkingRules || matchedVenueDocs[0].summary}
                      </p>
                    </div>
                  )}
                </div>

                {/* 会場クイック選択チップ（日程の会場・最近の会場・よく行く会場を統合） */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <span className="text-[11px] font-extrabold text-slate-600 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      よく行く会場・日程の会場（タップで即選択）
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {destination &&
                        destination.trim() &&
                        !presets.some((p) => p.query === destination.trim() || p.name === destination.trim()) && (
                          <button
                            type="button"
                            onClick={handleQuickPinCurrentVenue}
                            className="text-[10px] font-extrabold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-lg transition active:scale-95"
                            title="現在入力中の会場をよく行く会場にピン留め保存"
                          >
                            ⭐ 現在の会場を保存
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setShowAddPreset(!showAddPreset)}
                        className="text-[11px] font-bold text-emerald-700 hover:underline flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" /> 追加
                      </button>
                    </div>
                  </div>

                  {/* プリセット登録フォーム展開 */}
                  {showAddPreset && (
                    <form
                      onSubmit={handleAddPreset}
                      className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2.5 mb-2.5"
                    >
                      <div className="text-xs font-extrabold text-emerald-900">
                        新しいグラウンド・会場をプリセット登録
                      </div>
                      <input
                        id="new-preset-name"
                        type="text"
                        placeholder="表示名（例：〇〇第2グラウンド）"
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                        required
                      />
                      <PlaceAutocompleteInput
                        id="new-preset-query"
                        placeholder="住所や施設名で検索"
                        value={newPresetQuery}
                        onChange={(val) => setNewPresetQuery(val)}
                        onSelectSuggestion={(item) => {
                          setNewPresetQuery(item.fullQuery);
                          if (!newPresetName.trim()) setNewPresetName(item.title);
                        }}
                        className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                        ringColorClass="focus:ring-emerald-500"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 bg-emerald-600 text-white text-xs font-extrabold py-2 rounded-xl"
                        >
                          登録して選択
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddPreset(false)}
                          className="px-3 bg-white border border-slate-300 text-slate-600 text-xs font-bold py-2 rounded-xl"
                        >
                          キャンセル
                        </button>
                      </div>
                    </form>
                  )}

                  {/* 自動検出された「📅 日程の会場」「🕒 最近の会場」チップ */}
                  {autoDiscoveredVenues.length > 0 && (
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto pb-1.5 mb-1"
                      style={{ scrollbarWidth: 'none' }}
                    >
                      {autoDiscoveredVenues.map((v) => {
                        const isSelected = destination === v.query;
                        const isFromSchedule = v.source === 'schedule';
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => handleSelectPreset(v)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition border active:scale-95 flex items-center gap-1 shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : isFromSchedule
                                ? 'bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100 border-emerald-200'
                                : 'bg-amber-50/80 text-amber-900 hover:bg-amber-100 border-amber-200'
                            }`}
                            title={
                              isFromSchedule
                                ? `試合日程に登録されている会場: ${v.query}`
                                : `最近検索した会場: ${v.query}`
                            }
                          >
                            <span className="text-[10px]">{isFromSchedule ? '📅' : '🕒'}</span>
                            <span>{v.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-1"
                    style={{ scrollbarWidth: 'none' }}
                  >
                    {presets.map((p) => {
                      const isSelected = selectedPresetId === p.id || destination === p.query;
                      return (
                        <div
                          key={p.id}
                          className={`relative group shrink-0 inline-flex items-center rounded-xl border transition ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectPreset(p)}
                            className="pl-3 pr-1.5 py-1.5 text-xs font-extrabold whitespace-nowrap active:scale-95"
                          >
                            {p.name}
                          </button>
                          <button
                            type="button"
                            aria-label={`${p.name}を削除`}
                            onClick={(e) => handleDeletePreset(p.id, e)}
                            className={`pr-2 pl-1 py-1.5 rounded-r-xl transition ${
                              isSelected
                                ? 'text-emerald-200 hover:text-white hover:bg-emerald-700/60'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                            title="この会場を削除"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <hr className="border-slate-100" />

                {/* 移動日 & 集合時刻（スマホ完全対応: 2カラム均等・重なり＆はみ出し完全防止） */}
                <div className="w-full min-w-0">
                  <div className="grid grid-cols-2 gap-2.5 w-full min-w-0">
                    {/* 移動日入力 */}
                    <div className="min-w-0 overflow-hidden">
                      <label
                        htmlFor="travel-date-input"
                        onClick={handleOpenDatePicker}
                        className="text-xs font-extrabold text-slate-700 mb-1.5 flex items-center gap-1 truncate cursor-pointer hover:text-emerald-700 transition"
                      >
                        <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">移動日（試合日）</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          ref={dateInputRef}
                          id="travel-date-input"
                          type="date"
                          value={travelDate}
                          onClick={handleOpenDatePicker}
                          onChange={(e) => setTravelDate(e.target.value)}
                          className="w-full min-w-0 max-w-full h-11 bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl pl-2 pr-8 py-0 text-center flex items-center justify-center leading-none focus:ring-2 focus:ring-emerald-500 focus:outline-none transition box-border cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={handleOpenDatePicker}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-slate-200/60 active:scale-95 transition z-10"
                          aria-label="カレンダーを開く"
                          title="日付を選択"
                        >
                          <Calendar className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* 集合・到着時刻入力 */}
                    <div className="min-w-0 overflow-hidden">
                      <label
                        htmlFor="arrival-time-input"
                        onClick={handleOpenTimePicker}
                        className="text-xs font-extrabold text-slate-700 mb-1.5 flex items-center gap-1 truncate cursor-pointer hover:text-emerald-700 transition"
                      >
                        <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">集合・到着時刻</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          ref={timeInputRef}
                          id="arrival-time-input"
                          type="time"
                          value={arrivalTime}
                          onClick={handleOpenTimePicker}
                          onChange={(e) => setArrivalTime(e.target.value)}
                          className="w-full min-w-0 max-w-full h-11 bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl pl-2 pr-8 py-0 text-center flex items-center justify-center leading-none focus:ring-2 focus:ring-emerald-500 focus:outline-none transition box-border cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={handleOpenTimePicker}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-slate-200/60 active:scale-95 transition z-10"
                          aria-label="時計ピッカーを開く"
                          title="時刻を選択"
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* クイック日付ボタン（横スクロールで親枠のはみ出しを確実に防止） */}
                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-2.5 mt-0.5"
                    style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}
                  >
                    {quickDates.map((qd) => {
                      const active = travelDate === qd.dateStr;
                      return (
                        <button
                          key={qd.id}
                          type="button"
                          onClick={() => setTravelDate(qd.dateStr)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition active:scale-95 ${
                            active
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                          }`}
                        >
                          {qd.label} ({qd.dayName})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 到着バッファ選択 */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-extrabold text-slate-700">
                      {isTrainMode
                        ? '現地到着バッファ（改札・駅徒歩・集合余裕）'
                        : '現地到着バッファ（準備・駐車時間）'}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        isTrainMode ? 'text-indigo-700' : 'text-emerald-700'
                      }`}
                    >
                      {bufferMinutes}分前着
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {BUFFER_OPTIONS.map((opt) => {
                      const active = bufferMinutes === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setBufferMinutes(opt.value)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                            active
                              ? isTrainMode
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {opt.value}分
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 所要時間の手動上書き入力 (スマート折りたたみ対応) */}
                <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setShowManualOverride((prev) => !prev)}
                      className="text-[11px] font-extrabold text-slate-600 hover:text-slate-900 flex items-center gap-1 text-left"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>
                        {isTrainMode
                          ? '乗換案内の所要時間で手動調整する'
                          : 'Googleマップ実測時間で手動調整する'}
                      </span>
                      {(isTrainMode ? manualTransitMinutes : manualDriveMinutes) && (
                        <span className="ml-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                          {isTrainMode ? manualTransitMinutes : manualDriveMinutes}分で計算中
                        </span>
                      )}
                    </button>
                    <div className="flex items-center gap-2">
                      {(isTrainMode ? manualTransitMinutes : manualDriveMinutes) && (
                        <button
                          type="button"
                          onClick={() =>
                            isTrainMode ? setManualTransitMinutes('') : setManualDriveMinutes('')
                          }
                          className="text-[10px] text-rose-600 font-bold hover:underline"
                        >
                          解除
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowManualOverride((prev) => !prev)}
                        className="text-[10px] font-bold text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded-md bg-white border border-slate-200"
                      >
                        {showManualOverride || Boolean(isTrainMode ? manualTransitMinutes : manualDriveMinutes)
                          ? '閉じる'
                          : '入力'}
                      </button>
                    </div>
                  </div>

                  {(showManualOverride || Boolean(isTrainMode ? manualTransitMinutes : manualDriveMinutes)) && (
                    <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          max="360"
                          placeholder={
                            isTrainMode
                              ? '例: 45 (YahooやGoogleで調べた所要時間)'
                              : '例: 90 (Googleマップの最大時間などを手動反映)'
                          }
                          value={isTrainMode ? manualTransitMinutes : manualDriveMinutes}
                          onChange={(e) =>
                            isTrainMode
                              ? setManualTransitMinutes(e.target.value)
                              : setManualDriveMinutes(e.target.value)
                          }
                          className="flex-1 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900"
                        />
                        <span className="text-xs font-bold text-slate-600 shrink-0">分</span>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        {isTrainMode
                          ? '※YahooやGoogleで確認した正確な電車移動分数を入力すると、即座に出発時刻が再計算されます'
                          : '※Googleマップで調べた最大所要時間を入力すれば、その時間に合わせて出発時刻を再計算できます'}
                      </p>
                    </div>
                  )}
                </div>

                <hr className="border-slate-100" />

                {/* 出発地（自宅）スマート折りたたみ */}
                <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                        <Home className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-sky-700">出発地（自宅）</div>
                        <div className="text-xs font-bold text-slate-800 truncate">{origin}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {originSavedToast && (
                        <span className="text-[11px] font-bold text-emerald-600 animate-in fade-in duration-150">
                          ✓ 保存しました
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsOriginEditing(!isOriginEditing)}
                        className="text-xs font-bold text-sky-700 hover:text-sky-900 bg-white px-2.5 py-1 rounded-xl border border-sky-200 shrink-0 flex items-center gap-1 shadow-sm"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{isOriginEditing ? '閉じる' : '変更'}</span>
                      </button>
                    </div>
                  </div>

                  {isOriginEditing && (
                    <div className="mt-3 pt-3 border-t border-sky-200/60 space-y-2 animate-in fade-in duration-150">
                      <PlaceAutocompleteInput
                        id="origin-input"
                        testId="origin-input"
                        value={origin}
                        onChange={(val) => setOrigin(val)}
                        onSelectSuggestion={(item) => {
                          setOrigin(item.fullQuery);
                          const lat = item.lat ?? item.coords?.lat;
                          const lon = item.lon ?? item.coords?.lon;
                          if (lat != null && lon != null) {
                            saveCachedCoords(item.fullQuery, { lat, lon });
                          }
                          calculateRoute(item.fullQuery, destination);
                        }}
                        placeholder="自宅の住所・駅名・目印を入力"
                        className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900"
                        ringColorClass="focus:ring-sky-500"
                      />
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-500">※次回以降も自動で記憶されます</span>
                        <div className="flex items-center gap-2">
                          {originSavedToast && (
                            <span className="text-[11px] font-bold text-emerald-600 animate-in fade-in duration-150">
                              ✓ 保存しました
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveOriginFeedback();
                              setIsOriginEditing(false);
                              const trimmedOrigin = origin.trim();
                              if (trimmedOrigin && trimmedOrigin !== lastGeoRef.current.origin) {
                                calculateRoute(trimmedOrigin, destination);
                              }
                            }}
                            className="text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 px-3 py-1 rounded-lg"
                          >
                            決定
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 計算実行ボタン */}
                <button
                  type="button"
                  id="calculate-route-btn"
                  data-testid="calculate-route-btn"
                  onClick={() => calculateRoute(origin, destination)}
                  disabled={loading}
                  className={`w-full active:scale-[0.99] disabled:opacity-50 text-white font-extrabold py-3.5 px-4 rounded-2xl shadow-sm flex items-center justify-center gap-2 transition text-sm ${
                    isTrainMode
                      ? 'bg-indigo-600 hover:bg-indigo-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isTrainMode ? <Train className="w-4 h-4" /> : <Car className="w-4 h-4" />}
                  <span>
                    {loading
                      ? 'ルート計算中...'
                      : isTrainMode
                      ? '電車ルート・出発時間を計算する'
                      : '車ルート・出発時間を計算する'}
                  </span>
                </button>
              </section>

              {/* 3. 会場の最寄り駅案内 (電車モード時または駅がある場合に大きく表示) */}
              {nearbyStations && nearbyStations.length > 0 && (
                <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-extrabold text-indigo-900 flex items-center gap-1.5">
                      <Train className="w-4 h-4 text-indigo-600" />
                      <span>{destination} の最寄り駅・徒歩ルート</span>
                    </h2>
                    <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                      {nearbyStations.length}駅ヒット
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {nearbyStations.map((station, sIdx) => (
                      <div
                        key={station.id || sIdx}
                        className="bg-indigo-50/50 hover:bg-indigo-50 border border-indigo-200/80 rounded-2xl p-3 flex items-center justify-between gap-3 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-sm">
                            🚉
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-slate-900 truncate">
                              {station.name}
                            </div>
                            <div className="text-[11px] font-bold text-indigo-800">
                              会場まで 徒歩約 <strong>{station.walkMinutes}分</strong> (約{station.distanceMeters}m)
                            </div>
                          </div>
                        </div>

                        <a
                          href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                            origin
                          )}&destination=${encodeURIComponent(station.name)}&travelmode=transit`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-100 rounded-xl text-[11px] font-extrabold border border-indigo-200 shrink-0 flex items-center gap-1 shadow-sm"
                        >
                          <span>乗換案内</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 4. ルートマップ (Googleマップ 渋滞レイヤー / 路線図対応) */}
              <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                    <MapPin className={`w-4 h-4 ${isTrainMode ? 'text-indigo-600' : 'text-emerald-600'}`} />
                    <span>
                      {isTrainMode ? '電車・路線ルートマップ' : '車ルートマップ (標準地図 / 国土地理院)'}
                    </span>
                  </h2>
                  {(isTrainMode ? transitResult?.calculatedAt : routeResult?.calculatedAt) && (
                    <span className="text-[11px] text-slate-400 font-medium">
                      {(isTrainMode ? transitResult?.calculatedAt : routeResult?.calculatedAt)} 時点
                    </span>
                  )}
                </div>

                <ErrorBoundary compact>
                  <Suspense fallback={<LazyTabFallback />}>
                    <RouteMap
                      originCoords={routeResult?.originGeo}
                      destCoords={routeResult?.destGeo}
                      routeGeometry={
                        isTrainMode && transitResult?.coordinates && transitResult.coordinates.length > 0
                          ? { coordinates: transitResult.coordinates, isLatLng: true }
                          : routeResult?.geometry
                      }
                      nearbyParkings={nearbyParkings}
                      nearbyConveniences={nearbyConveniences}
                      nearbyStations={nearbyStations}
                      spotFilter={spotFilter}
                      selectedSpotId={selectedSpotId}
                      onSelectSpot={handleSelectSpot}
                      transportMode={transportMode}
                    />
                  </Suspense>
                </ErrorBoundary>
              </section>
            </>
          )}

          {/* ==================== タブ: 📅 試合日程・カレンダー管理 ==================== */}
          {activeTab === 'schedule' && (
            <div className="space-y-4">
              <ErrorBoundary compact>
                <Suspense fallback={<LazyTabFallback />}>
                  <ScheduleCalendarView
                    refreshTrigger={scheduleRefreshKey}
                    onSchedulesChange={handleSchedulesChanged}
                    onSelectForCalculation={handleSelectScheduleForCalculation}
                    onOpenImageImporter={() => setIsScheduleImporterOpen(true)}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}

          {/* ==================== タブ: 🅿️ 駐車場・周辺スポット / 🚉 駅・周辺施設 ==================== */}
          {activeTab === 'spots' && (
            <div className="space-y-4">
              {/* 📌 チーム登録の会場・駐車場ルール 自動通知バナー */}
              {matchedVenueDocs.length > 0 && (
                <div className="p-3.5 bg-amber-50 border-2 border-amber-300/90 rounded-3xl space-y-1.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <span>📌 チーム登録の会場・駐車場ルールあり（{matchedVenueDocs[0].title}）</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('vault')}
                      className="text-[11px] font-black text-white bg-amber-600 hover:bg-amber-700 px-2.5 py-1 rounded-lg shrink-0 transition active:scale-95"
                    >
                      詳細・PDFを見る ➔
                    </button>
                  </div>
                  <p className="text-xs font-bold text-amber-900 leading-relaxed">
                    {matchedVenueDocs[0].parkingRules || matchedVenueDocs[0].summary}
                  </p>
                </div>
              )}

              {/* ルートマップ（スポット連動表示） */}
              <section className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                    <MapPin className={`w-4 h-4 ${isTrainMode ? 'text-indigo-600' : 'text-emerald-600'}`} />
                    <span>
                      {destination} 周辺の{isTrainMode ? '最寄り駅＆コンビニ' : '駐車場＆コンビニ'}
                    </span>
                  </h2>
                </div>
                <ErrorBoundary compact>
                  <Suspense fallback={<LazyTabFallback />}>
                    <RouteMap
                      originCoords={routeResult?.originGeo}
                      destCoords={routeResult?.destGeo}
                      routeGeometry={
                        isTrainMode && transitResult?.coordinates && transitResult.coordinates.length > 0
                          ? { coordinates: transitResult.coordinates, isLatLng: true }
                          : routeResult?.geometry
                      }
                      nearbyParkings={nearbyParkings}
                      nearbyConveniences={nearbyConveniences}
                      nearbyStations={nearbyStations}
                      spotFilter={spotFilter}
                      selectedSpotId={selectedSpotId}
                      onSelectSpot={handleSelectSpot}
                      transportMode={transportMode}
                    />
                  </Suspense>
                </ErrorBoundary>
              </section>

              {/* 最寄り駅リストカード (タブ2でも常時確認可能) */}
              {nearbyStations && nearbyStations.length > 0 && (
                <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-3xl p-4 space-y-2">
                  <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                    <Train className="w-4 h-4 text-indigo-600" />
                    <span>会場の最寄り駅一覧（徒歩連絡）</span>
                  </div>
                  <div className="space-y-1.5">
                    {nearbyStations.map((st, i) => (
                      <div key={st.id || i} className="bg-white rounded-xl p-2.5 flex items-center justify-between border border-indigo-100">
                        <div>
                          <div className="text-xs font-black text-slate-900">{st.name}</div>
                          <div className="text-[11px] font-bold text-slate-500">
                            会場まで約{st.distanceMeters}m (徒歩約{st.walkMinutes}分)
                          </div>
                        </div>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                            origin
                          )}&destination=${encodeURIComponent(st.name)}&travelmode=transit`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg border border-indigo-200 flex items-center gap-1"
                        >
                          <span>乗換</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 駐車場・コンビニ詳細リスト */}
              {routeResult?.destGeo ? (
                <ErrorBoundary compact>
                  <Suspense fallback={<LazyTabFallback />}>
                    <NearbySpotsSection
                      destGeo={routeResult.destGeo}
                      destName={destination}
                      parkings={nearbyParkings}
                      conveniences={nearbyConveniences}
                      loading={spotsLoading}
                      error={spotsError}
                      onRefresh={() => loadNearbySpots(routeResult.destGeo, destination)}
                      activeFilter={spotFilter}
                      setActiveFilter={setSpotFilter}
                      selectedSpotId={selectedSpotId}
                      onSelectSpot={handleSelectSpot}
                    />
                  </Suspense>
                </ErrorBoundary>
              ) : (
                <div className="bg-white rounded-3xl p-8 text-center text-slate-400 text-xs">
                  「逆算ナビ」タブで目的地を決定すると、周辺駐車場・コンビニが自動検索されます。
                </div>
              )}
            </div>
          )}

          {/* ==================== タブ 3: 🎒 持ち物・天気 ==================== */}
          {activeTab === 'checklist' && (
            <div className="space-y-4">
              <ErrorBoundary compact>
                <Suspense fallback={<LazyTabFallback />}>
                  <MatchWeatherChecklist
                    destGeo={routeResult?.destGeo}
                    destName={destination}
                    travelDate={travelDate}
                    transportMode={transportMode}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}

          {/* ==================== タブ 5: 📚 チームノート（会場資料・体力測定・助言） ==================== */}
          {activeTab === 'vault' && (
            <div className="space-y-4">
              <ErrorBoundary compact>
                <Suspense fallback={<LazyTabFallback />}>
                  <TeamVaultView
                    refreshTrigger={vaultRefreshKey}
                    onApplyVenueToCalc={(venueName) => {
                      setDestination(venueName);
                      setSelectedPresetId(null);
                      recordRecentVenue(venueName);
                      setActiveTab('calc');
                      skipNextAutoRecalcRef.current = true;
                      calculateRoute(origin, venueName);
                    }}
                    highlightVenueName={destination}
                    onVaultChanged={handleVaultChanged}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}

          {/* スマホホーム画面追加のミニヒント */}
          <footer className="text-center text-xs text-slate-400 pt-2 pb-6 space-y-1">
            <p className="font-bold text-slate-500">
              📱 スマホの「ホーム画面に追加」でアプリとして使えます
            </p>
            <p className="text-[11px]">
              iPhone (Safari): 共有ボタン →「ホーム画面に追加」
            </p>
          </footer>
        </main>

        {/* 📱 スマホ・PC共通 固定ボトムナビゲーションバー（セーフエリア・ホームバー対応） */}
        <div
          style={{
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 6px)',
          }}
          className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pt-1.5 px-1.5 grid grid-cols-5 gap-1 max-w-md mx-auto shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('calc');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition ${
              activeTab === 'calc'
                ? isTrainMode
                  ? 'bg-indigo-50 text-indigo-700 font-extrabold'
                  : 'bg-emerald-50 text-emerald-700 font-extrabold'
                : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
          >
            {isTrainMode ? (
              <Train className={`w-5 h-5 ${activeTab === 'calc' ? 'stroke-[2.5]' : ''}`} />
            ) : (
              <Car className={`w-5 h-5 ${activeTab === 'calc' ? 'stroke-[2.5]' : ''}`} />
            )}
            <span className="text-[10px]">逆算ナビ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('schedule');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition relative ${
              activeTab === 'schedule'
                ? isTrainMode
                  ? 'bg-indigo-50 text-indigo-700 font-extrabold'
                  : 'bg-emerald-50 text-emerald-700 font-extrabold'
                : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
          >
            <div className="relative">
              <CalendarCheck className={`w-5 h-5 ${activeTab === 'schedule' ? 'stroke-[2.5]' : ''}`} />
              {upcomingScheduleCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-black flex items-center justify-center shadow-sm">
                  {upcomingScheduleCount}
                </span>
              )}
            </div>
            <span className="text-[10px]">試合日程</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('spots');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition relative ${
              activeTab === 'spots'
                ? isTrainMode
                  ? 'bg-indigo-50 text-indigo-700 font-extrabold'
                  : 'bg-emerald-50 text-emerald-700 font-extrabold'
                : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
          >
            <div className="relative">
              <MapPin className={`w-5 h-5 ${activeTab === 'spots' ? 'stroke-[2.5]' : ''}`} />
              {(isTrainMode ? nearbyStations.length : nearbyParkings.length) > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-slate-200 text-slate-700 text-[9px] font-extrabold flex items-center justify-center">
                  {isTrainMode ? nearbyStations.length : nearbyParkings.length}
                </span>
              )}
            </div>
            <span className="text-[10px]">{isTrainMode ? '駅・周辺' : '駐車場'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('checklist');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition ${
              activeTab === 'checklist'
                ? isTrainMode
                  ? 'bg-indigo-50 text-indigo-700 font-extrabold'
                  : 'bg-emerald-50 text-emerald-700 font-extrabold'
                : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
          >
            <CheckSquare className={`w-5 h-5 ${activeTab === 'checklist' ? 'stroke-[2.5]' : ''}`} />
            <span className="text-[10px]">持ち物</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('vault');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition relative ${
              activeTab === 'vault'
                ? isTrainMode
                  ? 'bg-indigo-50 text-indigo-700 font-extrabold'
                  : 'bg-emerald-50 text-emerald-700 font-extrabold'
                : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
          >
            <div className="relative">
              <BookOpen className={`w-5 h-5 ${activeTab === 'vault' ? 'stroke-[2.5]' : ''}`} />
              {matchedVenueDocs.length > 0 && (
                <span className="absolute -top-1 -right-2 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
              )}
            </div>
            <span className="text-[10px]">ノート</span>
          </button>
        </div>

        {/* 📸 画像インポーター（全画面ポップアップモーダル：トップ画面・日程タブ共通） */}
        {isScheduleImporterOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-importer-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsScheduleImporterOpen(false);
            }}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 id="schedule-importer-modal-title" className="text-sm font-black text-slate-900 leading-tight">
                      日程表画像から一発解析・カレンダー蓄積
                    </h3>
                    <p className="text-[10px] font-bold text-slate-500">
                      LINEのスクショや写真をアップロード（複数枚OK）
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsScheduleImporterOpen(false)}
                  aria-label="閉じる"
                  className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 font-bold transition"
                  title="閉じる"
                >
                  ✕
                </button>
              </div>

              <ErrorBoundary compact>
                <Suspense fallback={<LazyTabFallback />}>
                  <ScheduleImageImporter
                    isOpen={true}
                    hideHeader={true}
                    onToggleOpen={() => setIsScheduleImporterOpen((p) => !p)}
                    onApplySchedule={(payload) => {
                      handleApplySchedule(payload);
                      setIsScheduleImporterOpen(false);
                    }}
                    onSaveToSchedules={() => {
                      handleSchedulesChanged();
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        )}

        {/* ⚙️ 設定メニューモーダル */}
        {isSettingsModalOpen && (
          <ErrorBoundary compact>
            <Suspense fallback={null}>
              <SettingsDrawerModal
                isOpen={isSettingsModalOpen}
                onClose={() => setIsSettingsModalOpen(false)}
                familyId={familyId}
                gmapsApiKey={gmapsApiKey}
                loading={loading}
                onOpenFamilyCloud={() => setIsFamilyCloudModalOpen(true)}
                onOpenGmaps={() => setIsGmapsModalOpen(true)}
                onRecalculate={() => calculateRoute(origin, destination)}
                onToggleKidsMode={() => handleToggleKidsMode(true)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* Google Maps APIキー設定モーダル */}
        {isGmapsModalOpen && (
          <ErrorBoundary compact>
            <Suspense fallback={null}>
              <GoogleMapsKeyModal
                isOpen={isGmapsModalOpen}
                onClose={() => setIsGmapsModalOpen(false)}
                onKeySaved={(k) => {
                  setGmapsApiKey(k);
                  if (k) {
                    calculateRoute(origin, destination);
                  }
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* ☁️ 家族クラウド自動同期モーダル */}
        {isFamilyCloudModalOpen && (
          <ErrorBoundary compact>
            <Suspense fallback={null}>
              <FamilyCloudModal
                isOpen={isFamilyCloudModalOpen}
                onClose={() => setIsFamilyCloudModalOpen(false)}
                familyId={familyId}
                onFamilyIdChanged={(newId) => {
                  setFamilyId(newId);
                  setScheduleRefreshKey((k) => k + 1);
                  setVaultRefreshKey((k) => k + 1);
                }}
                onManualSyncCompleted={() => {
                  setScheduleRefreshKey((k) => k + 1);
                  setVaultRefreshKey((k) => k + 1);
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </div>
  );
}

