/**
 * SurfCore 一体版 — DSH 设置页（Client 半侧）。
 * 只通过同一个 Host 的本地 API 读取状态；不再访问旧桥接或旧控制台。
 */
window.__ModuleLoader__.load({
  id: "@local/surfcore-unified",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const API = "/dsh-surfcore-unified/api";
    const LOCAL_VOICE_NAMES = {
      "loli12-gsv": "小鲸鱼（初始）",
      "age12-cloud": "十二岁·云端",
      "delisa-gsv": "德丽莎·合训",
      "klee-gsv": "可莉·合训",
      "mansui-gsv": "满穗·合训",
      "bronya-gsv": "布洛妮娅·合训",
      "huohua": "火花",
      "cqmda2k": "C 版音色·初训",
      "cqmda2k-v2": "C 版音色·重训",
      "huayan": "花颜·备用女声",
    };
    const LOCAL_VOICE_ORDER = ["loli12-gsv", "delisa-gsv", "klee-gsv", "mansui-gsv", "bronya-gsv", "age12-cloud", "huohua", "cqmda2k", "cqmda2k-v2", "huayan"];
    const localVoiceLabel = (id, fallback) => LOCAL_VOICE_NAMES[id] || String(fallback || id || "未选择");
    const orderedVoices = (list) => [...(list ?? [])].sort((a, b) => {
      const ai = LOCAL_VOICE_ORDER.indexOf(a.id); const bi = LOCAL_VOICE_ORDER.indexOf(b.id);
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || String(a.id).localeCompare(String(b.id));
    });
    const VOLUME_MIN_DB = -12;
    const VOLUME_MAX_DB = 12;
    const VOLUME_STEP_DB = 0.5;
    const normalizeClientDb = (value) => {
      const n = Number(value);
      if (!Number.isFinite(n)) return 0;
      const clamped = Math.min(VOLUME_MAX_DB, Math.max(VOLUME_MIN_DB, n));
      const v = Math.round(clamped / VOLUME_STEP_DB) * VOLUME_STEP_DB;
      return Object.is(v, -0) ? 0 : v;
    };
    const formatDb = (value) => {
      const v = normalizeClientDb(value);
      return `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;
    };
    const dbToGain = (value) => 10 ** (normalizeClientDb(value) / 20);
    const CSS = `
.scu-app{max-width:1040px;margin:0 auto;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-base);overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.12);max-height:calc(100vh - 24px);display:flex;flex-direction:column}
.scu-head{padding:18px 20px 14px;border-bottom:1px solid var(--dsw-alias-border-l2);background:linear-gradient(135deg,rgba(31,111,235,.10),rgba(255,122,162,.08))}
.scu-title{font-size:20px;font-weight:700;margin:0 0 4px}
.scu-sub{font-size:12px;color:var(--dsw-alias-label-secondary);margin:0}
.scu-tabs{display:flex;gap:4px;padding:8px 14px;border-bottom:1px solid var(--dsw-alias-border-l2);overflow-x:auto;flex:0 0 auto;background:var(--dsw-alias-bg-layer-2)}
.scu-tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:7px 10px;white-space:nowrap;cursor:pointer;font-size:13px}
.scu-tab:hover{background:rgba(127,127,127,.12)}
.scu-tab.on{background:rgba(127,127,127,.18);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2)}
.scu-body{padding:14px 18px 18px;overflow:auto;min-height:260px}
.scu-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:12px 14px;margin-bottom:10px;background:var(--dsw-alias-bg-layer-2)}
.scu-card h4{margin:0 0 6px;font-size:14px}
.scu-hint{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:18px}
.scu-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.scu-card-wide{grid-column:1 / -1}
.scu-stat{border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2)}
.scu-stat .n{font-size:20px;font-weight:700}
.scu-pill{display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;margin-left:6px;background:rgba(127,127,127,.14);color:var(--dsw-alias-label-secondary)}
.scu-pill.ok{color:var(--dsw-alias-state-success-primary)}
.scu-pill.warn{color:var(--dsw-alias-state-warn-primary)}
.scu-pill.bad{color:var(--dsw-alias-state-error-primary)}
.scu-actions{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
.scu-btn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 10px;cursor:pointer;white-space:nowrap;flex:0 0 auto}
.scu-btn:hover{background:rgba(127,127,127,.12)}
.scu-btn.primary{background:rgba(127,127,127,.18);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary);font-weight:600}
.scu-table{width:100%;border-collapse:collapse;font-size:12px}
.scu-table th,.scu-table td{text-align:left;padding:7px 6px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.scu-table th{color:var(--dsw-alias-label-secondary);font-weight:500}
.scu-err{color:var(--dsw-alias-state-error-primary);font-size:12px}
.scu-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary)}
.scu-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:5px 8px;font-size:12px}
.scu-input:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:0}
.scu-volume{margin-top:10px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base)}
.scu-volume-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap}
.scu-volume-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.scu-volume-sub{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:6px}
.scu-volume-row{display:flex;align-items:center;gap:10px}
.scu-volume-icon{display:flex;align-items:center;color:var(--dsw-alias-label-secondary);flex:0 0 auto}
.scu-volume-range{flex:1 1 auto;min-width:0;height:4px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.scu-volume-val{flex:0 0 auto;min-width:66px;text-align:right;font-variant-numeric:tabular-nums;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.scu-volume-val.zero{color:var(--dsw-alias-label-secondary)}
.scu-volume-reset{flex:0 0 auto;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer}
.scu-volume-reset:hover{background:rgba(127,127,127,.12);color:var(--dsw-alias-label-primary)}
.scu-subtabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.scu-subtab{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);border-radius:999px;padding:4px 10px;cursor:pointer;font-size:12px}
.scu-subtab.on{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary);font-weight:600}
.scu-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:8px}
.scu-field{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-2)}
.scu-field-label{font-size:12px;font-weight:600;margin-bottom:4px}
.scu-field .scu-hint{margin-top:4px}
.scu-field select.scu-input{width:100%}
.scu-secret-state{font-size:11px;color:var(--dsw-alias-state-success-primary);margin-left:6px}
.scu-badge{display:inline-block;font-size:10px;padding:0 5px;border-radius:4px;margin-left:5px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.scu-savebar{background:var(--dsw-alias-bg-base);padding:10px 18px 14px;border-top:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap;flex:0 0 auto}
.scu-search{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:7px 10px;font-size:13px;margin-bottom:10px}
.scu-legacy-list{margin:6px 0 0 18px;padding:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px}
.scu-pet{position:fixed;right:18px;bottom:18px;z-index:900;font-size:13px}
.scu-pet-fab{width:44px;height:44px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);font-size:24px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.scu-pet-panel{width:260px;margin-top:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:10px;box-shadow:0 10px 30px rgba(0,0,0,.3)}
.scu-pet-log{max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:6px;margin-bottom:8px}
.scu-pet-bubble{white-space:pre-wrap;border-radius:9px;padding:5px 8px;background:var(--dsw-alias-bg-layer-2);max-width:90%}
.scu-pet-bubble.me{align-self:flex-end;background:rgba(127,127,127,.18)}
.scu-pet-row{display:flex;gap:6px}
.scu-pet-voice{position:fixed;right:18px;bottom:70px;z-index:901;font-size:12px;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.scu-pet-voice-bubble{max-width:260px;padding:6px 9px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);white-space:pre-wrap;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.scu-pet-voice-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:6px 11px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.2)}
.scu-pet-voice-btn.rec{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);background:rgba(255,80,80,.12)}
.scu-pet-voice-btn:disabled{opacity:.65;cursor:default}
`;

    function stateClass(state) {
      if (state === "ready") return "ok";
      if (state === "disabled" || state === "stopped") return "warn";
      if (state === "error") return "bad";
      return "";
    }

    function moduleLabel(state) {
      if (state === "ready") return "就绪";
      if (state === "pending") return "待连接";
      if (state === "stopped") return "已停止";
      if (state === "disabled") return "已禁用";
      if (state === "starting") return "启动中";
      if (state === "error") return "错误";
      return state || "未知";
    }

    function getPath(obj, path) {
      let cur = obj;
      for (const part of String(path).split(".")) {
        if (cur == null) return undefined;
        cur = cur[part];
      }
      return cur;
    }

    function buildPatch(draft) {
      const patch = {};
      for (const [key, value] of Object.entries(draft)) {
        const parts = String(key).split(".");
        let cur = patch;
        for (let i = 0; i < parts.length - 1; i += 1) {
          if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
          cur = cur[parts[i]];
        }
        cur[parts[parts.length - 1]] = value;
      }
      return patch;
    }

    function localDate() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function UnifiedSettings() {
      const [data, setData] = useState(null);
      const [schema, setSchema] = useState(null);
      const [tab, setTab] = useState("overview");
      const [group, setGroup] = useState("");
      const [advOpen, setAdvOpen] = useState(() => {
        try { return localStorage.getItem("scu-simple-mode") === "0"; } catch { return false; }
      });
      const [simpleMode, setSimpleMode] = useState(() => {
        try { return localStorage.getItem("scu-simple-mode") !== "0"; } catch { return true; }
      });
      const [search, setSearch] = useState("");
      const [actionBusy, setActionBusy] = useState("");
      const [actionNotice, setActionNotice] = useState("");
      const [moduleChecks, setModuleChecks] = useState({});
      const [migrationInfo, setMigrationInfo] = useState(null);
      const [err, setErr] = useState("");
      const [busy, setBusy] = useState(false);
      const [draft, setDraft] = useState({});
      const [saving, setSaving] = useState(false);
      const [notice, setNotice] = useState("");
      const [diaryEntries, setDiaryEntries] = useState([]);
      const [diaryDate, setDiaryDate] = useState(localDate);
      const [diaryText, setDiaryText] = useState("");
      const [diaryNotice, setDiaryNotice] = useState("");
      const [diaryGenerating, setDiaryGenerating] = useState(false);
      const [memoryManual, setMemoryManual] = useState([]);
      const [memoryTitle, setMemoryTitle] = useState("");
      const [memoryText, setMemoryText] = useState("");
      const [memoryNotice, setMemoryNotice] = useState("");
      const [vectorData, setVectorData] = useState(null);
      const [vectorBusy, setVectorBusy] = useState("");
      const [vectorNotice, setVectorNotice] = useState("");
      const [growthData, setGrowthData] = useState(null);
      const [growthBusy, setGrowthBusy] = useState(false);
      const [growthNotice, setGrowthNotice] = useState("");
      const [moodData, setMoodData] = useState(null);
      const [moodBusy, setMoodBusy] = useState(false);
      const [moodNotice, setMoodNotice] = useState("");
      const [biliGrowthData, setBiliGrowthData] = useState(null);
      const [biliGrowthBusy, setBiliGrowthBusy] = useState(false);
      const [biliGrowthNotice, setBiliGrowthNotice] = useState("");
      const [characterData, setCharacterData] = useState(null);
      const [personaData, setPersonaData] = useState(null);
      const [characterNotice, setCharacterNotice] = useState("");
      const [personaLayer, setPersonaLayer] = useState("full");
      const [personaScene, setPersonaScene] = useState("qq-group");
      const [personaText, setPersonaText] = useState("");
      const [personaPresetBusy, setPersonaPresetBusy] = useState("");
      const [personaPresetNotice, setPersonaPresetNotice] = useState("");
      const [exportDir, setExportDir] = useState("");
      const [exportBusy, setExportBusy] = useState("");
      const [exportNotice, setExportNotice] = useState("");
      const [importFile, setImportFile] = useState("");
      const [importBusy, setImportBusy] = useState(false);
      const [importNotice, setImportNotice] = useState("");
      const [dataPackFile, setDataPackFile] = useState("");
      const [dataPackPassword, setDataPackPassword] = useState("");
      const [dataPackBusy, setDataPackBusy] = useState(false);
      const [dataPackNotice, setDataPackNotice] = useState("");
      const [newCharacterName, setNewCharacterName] = useState("");
      const [newCharacterPersona, setNewCharacterPersona] = useState("");
      const [notifyTestNotice, setNotifyTestNotice] = useState("");
      const [diagLogs, setDiagLogs] = useState([]);
      const [diagLogMeta, setDiagLogMeta] = useState({ recentErrors: [], log: null });
      const [evalReport, setEvalReport] = useState(null);
      const [evalReportBusy, setEvalReportBusy] = useState(false);
      const [evalRunNotice, setEvalRunNotice] = useState("");
      const [alignData, setAlignData] = useState(null);
      const [alignNotice, setAlignNotice] = useState("");
      const [alignLabel, setAlignLabel] = useState("");
      const [alignQq, setAlignQq] = useState("");
      const [alignBili, setAlignBili] = useState("");
      const [alignNote, setAlignNote] = useState("");
      const [biliAccounts, setBiliAccounts] = useState(null);
      const [biliAccountNotice, setBiliAccountNotice] = useState("");
      const [biliQr, setBiliQr] = useState(null);
      const [snowCandidates, setSnowCandidates] = useState([]);
      const [snowSelectedUin, setSnowSelectedUin] = useState("");
      const [snowNotice, setSnowNotice] = useState("");
      const [snowBusy, setSnowBusy] = useState("");
      const [watchEntries, setWatchEntries] = useState([]);
      const [watchQuery, setWatchQuery] = useState("");
      const [voiceList, setVoiceList] = useState([]);
      const [voiceDefault, setVoiceDefault] = useState("");
      const [voicePreviewNotice, setVoicePreviewNotice] = useState("");
      const [voicePreviewBusy, setVoicePreviewBusy] = useState(false);
      const [voicePacksData, setVoicePacksData] = useState(null);
      const [voicePackNotice, setVoicePackNotice] = useState("");
      const [voicePackBusy, setVoicePackBusy] = useState("");
      const [singVoiceList, setSingVoiceList] = useState([]);
      const [singVoiceCurrent, setSingVoiceCurrent] = useState("");
      const [singVoiceNotice, setSingVoiceNotice] = useState("");
      const [singPreviewNotice, setSingPreviewNotice] = useState("");
      const [singPreviewBusy, setSingPreviewBusy] = useState(false);
      const [singVolumeDb, setSingVolumeDb] = useState(0);
      const [singVolumeNotice, setSingVolumeNotice] = useState("");
      const [voiceVolumeDb, setVoiceVolumeDb] = useState(0);
      const [voiceVolumeNotice, setVoiceVolumeNotice] = useState("");
      const previewAudioRef = useRef(null);
      const previewAudioSeqRef = useRef(0);
      const singVolumeDbRef = useRef(0);
      const voiceVolumeDbRef = useRef(0);
      const singSaveTimerRef = useRef(null);
      const voiceSaveTimerRef = useRef(null);
      const singSaveSeqRef = useRef(0);
      const voiceSaveSeqRef = useRef(0);
      const [knowledgeFeedback, setKnowledgeFeedback] = useState(null);
      const [knowledgeNotice, setKnowledgeNotice] = useState("");
      const [petConfig, setPetConfig] = useState(() => window.__SCU_PET_CONFIG_SECTION__ || null);
      const [petUiError, setPetUiError] = useState(() => window.__SCU_PET_UI_ERROR__ || "");
      const [qqSessions, setQqSessions] = useState([]);
      const [qqSessionBusy, setQqSessionBusy] = useState("");
      const [qqSessionNotice, setQqSessionNotice] = useState("");
      const [replyOffOpen, setReplyOffOpen] = useState({});
      const [modelSync, setModelSync] = useState(null);
      const [modelSyncProvider, setModelSyncProvider] = useState("");
      const [modelSyncModel, setModelSyncModel] = useState("");
      const [modelSyncPicked, setModelSyncPicked] = useState({});
      const modelSyncPickedRef = useRef({});
      const [modelSyncBusy, setModelSyncBusy] = useState("");
      const [modelSyncNotice, setModelSyncNotice] = useState("");
      const [modelCatalog, setModelCatalog] = useState({ providers: [], models: {} });

      useEffect(() => () => {
        stopPreviewAudio();
        clearSaveTimer("sing");
        clearSaveTimer("voice");
        singSaveSeqRef.current += 1;
        voiceSaveSeqRef.current += 1;
      }, []);

      const load = useCallback(async () => {
        setBusy(true);
        try {
          const res = await fetch(`${API}/overview`, { cache: "no-store", headers: { accept: "application/json" } });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setData(body);
          setErr("");
        } catch (e) {
          setErr(String(e?.message || e));
        } finally {
          setBusy(false);
        }
      }, []);

      useEffect(() => {
        void load();
        const timer = setInterval(() => void load(), 15000);
        return () => clearInterval(timer);
      }, [load]);

      useEffect(() => {
        let alive = true;
        (async () => {
          try {
            const res = await fetch(`${API}/settings/schema`, { cache: "no-store" });
            const body = await res.json();
            if (alive && res.ok && body.ok) setSchema(body);
          } catch {}
        })();
        return () => { alive = false; };
      }, []);

      useEffect(() => {
        const onReady = () => {
          setPetConfig(() => window.__SCU_PET_CONFIG_SECTION__ || null);
          setPetUiError(window.__SCU_PET_UI_ERROR__ || "");
        };
        window.addEventListener("scu-pet-config-ready", onReady);
        onReady();
        return () => window.removeEventListener("scu-pet-config-ready", onReady);
      }, []);

      const loadDiary = useCallback(async () => {
        try {
          const res = await fetch(`${API}/diary?limit=100`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setDiaryEntries(body.entries ?? []);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "diary") void loadDiary(); }, [tab, loadDiary]);

      const loadQqSessions = useCallback(async () => {
        try {
          const res = await fetch(`${API}/qq/conversations`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setQqSessions(Array.isArray(body.conversations) ? body.conversations : []);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "qq") void loadQqSessions(); }, [tab, loadQqSessions]);

      const loadModelSync = useCallback(async () => {
        try {
          const res = await fetch(`${API}/model-sync`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) {
            setModelSync(body);
            const ms = body.modelSync ?? {};
            setModelSyncProvider(String(ms.provider || ""));
            setModelSyncModel(String(ms.model || ""));
            const picked = Object.fromEntries((body.targets ?? []).map((t) => [t.id, t.enabled === true]));
            modelSyncPickedRef.current = picked;
            setModelSyncPicked(picked);
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "model") void loadModelSync(); }, [tab, loadModelSync]);

      const loadModelCatalog = useCallback(async () => {
        try {
          const res = await fetch(`${API}/models`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setModelCatalog({ providers: Array.isArray(body.providers) ? body.providers : [], models: body.models && typeof body.models === "object" ? body.models : {} });
        } catch {}
      }, []);

      useEffect(() => { if (tab === "model") void loadModelCatalog(); }, [tab, loadModelCatalog]);

      const loadMemory = useCallback(async () => {
        try {
          const res = await fetch(`${API}/memory`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setMemoryManual(body.manual ?? []);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "memory") void loadMemory(); }, [tab, loadMemory]);

      const loadVector = useCallback(async () => {
        try {
          const res = await fetch(`${API}/vector-memory`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setVectorData(body);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "memory") void loadVector(); }, [tab, loadVector]);

      const loadGrowth = useCallback(async () => {
        try {
          const res = await fetch(`${API}/growth`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setGrowthData(body);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "memory") void loadGrowth(); }, [tab, loadGrowth]);

      const loadMood = useCallback(async () => {
        try {
          const res = await fetch(`${API}/mood`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setMoodData(body);
        } catch {}
      }, []);
      useEffect(() => { if (tab === "memory") void loadMood(); }, [tab, loadMood]);

      const loadBiliGrowth = useCallback(async () => {
        try {
          const res = await fetch(`${API}/bili-growth`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setBiliGrowthData(body);
        } catch {}
      }, []);
      useEffect(() => { if (tab === "memory") void loadBiliGrowth(); }, [tab, loadBiliGrowth]);

      const resetMood = useCallback(async () => {
        if (!window.confirm("清空当前短期情绪？")) return;
        setMoodBusy(true); setMoodNotice("");
        try {
          const res = await fetch(`${API}/mood/reset`, { method: "POST", headers: { accept: "application/json" } });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setMoodNotice("情绪已清空");
          await loadMood();
        } catch (e) { setMoodNotice(`清空失败：${String(e?.message || e)}`); }
        finally { setMoodBusy(false); }
      }, [loadMood]);

      const resetBiliGrowth = useCallback(async () => {
        if (!window.confirm("清空 B站见闻卡？")) return;
        setBiliGrowthBusy(true); setBiliGrowthNotice("");
        try {
          const res = await fetch(`${API}/bili-growth/reset`, { method: "POST", headers: { accept: "application/json" } });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setBiliGrowthNotice("见闻卡已清空");
          await loadBiliGrowth();
        } catch (e) { setBiliGrowthNotice(`清空失败：${String(e?.message || e)}`); }
        finally { setBiliGrowthBusy(false); }
      }, [loadBiliGrowth]);

      const resetGrowth = useCallback(async () => {
        if (!window.confirm("重置成长档案？偏好、习惯、关系和阶段都会清空，核心人格不受影响。")) return;
        setGrowthBusy(true); setGrowthNotice("");
        try {
          const res = await fetch(`${API}/growth/reset`, { method: "POST", headers: { accept: "application/json" } });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setGrowthNotice("成长档案已重置");
          await loadGrowth();
        } catch (e) {
          setGrowthNotice(`重置失败：${String(e?.message || e)}`);
        } finally { setGrowthBusy(false); }
      }, [loadGrowth]);

      const loadCharacters = useCallback(async () => {
        try {
          const res = await fetch(`${API}/characters`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setCharacterData(body);
          const pres = await fetch(`${API}/persona`, { cache: "no-store" });
          const pbody = await pres.json().catch(() => ({}));
          if (pres.ok && pbody.ok) {
            setPersonaData(pbody);
            setPersonaText(pbody.layers?.full?.text || pbody.layers?.core?.text || "");
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "characters") void loadCharacters(); }, [tab, loadCharacters]);
      useEffect(() => { void loadCharacters(); }, [loadCharacters]);

      const personaPresetAction = useCallback(async (action, extra = {}) => {
        setPersonaPresetBusy(action);
        setPersonaPresetNotice("");
        try {
          const res = await fetch(`${API}/persona/preset`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ action, ...extra }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          await loadCharacters();
          setPersonaPresetNotice(action === "switch"
            ? `已切换到「${body.name || extra.name || "所选预设"}」`
            : action === "save" ? `已保存预设「${body.name || extra.name || ""}」` : "已删除预设");
        } catch (e) {
          setPersonaPresetNotice(`${action === "switch" ? "切换" : action === "save" ? "保存" : "删除"}失败：${String(e?.message || e)}`);
        } finally {
          setPersonaPresetBusy("");
        }
      }, [loadCharacters]);

      const switchPersonaPreset = useCallback(async (id) => {
        const preset = (personaData?.presets ?? []).find((p) => p.id === id);
        if (!preset || id === personaData?.activePresetId) return;
        if (!window.confirm(`切换后会立即使用「${preset.name}」，当前人格卡会先自动备份；确定切换吗？`)) return;
        await personaPresetAction("switch", { id });
      }, [personaData, personaPresetAction]);

      const saveCurrentPersonaPreset = useCallback(async () => {
        const name = window.prompt("新预设名称", "小鲸鱼白米");
        if (!name || !name.trim()) return;
        const note = window.prompt("版本备注（用一句大白话说明这个版本，可留空）", "");
        await personaPresetAction("save", { name: name.trim(), note: (note || "").trim() });
      }, [personaPresetAction]);

      const editPersonaPresetNote = useCallback(async () => {
        const active = (personaData?.presets ?? []).find((p) => p.id === personaData?.activePresetId);
        if (!active) return;
        const note = window.prompt("版本备注（用一句大白话说明这个版本）", active.note || "");
        if (note === null) return;
        await personaPresetAction("note", { id: active.id, note: note.trim() });
      }, [personaData, personaPresetAction]);

      const deletePersonaPreset = useCallback(async (id) => {
        const preset = (personaData?.presets ?? []).find((p) => p.id === id);
        if (!preset || preset.readonly) return;
        if (!window.confirm(`删除预设「${preset.name}」？`)) return;
        await personaPresetAction("delete", { id });
      }, [personaData, personaPresetAction]);

      const runExport = useCallback(async (format) => {
        setExportBusy(format);
        setExportNotice("");
        try {
          const res = await fetch(`${API}/character/export`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ format, dir: exportDir.trim() }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setExportNotice(`已导出（${(Number(body.bytes || 0) / 1024 / 1024).toFixed(2)} MB）：${body.out}`);
        } catch (e) {
          setExportNotice(`导出失败：${String(e?.message || e)}`);
        } finally {
          setExportBusy("");
        }
      }, [exportDir]);

      const runImport = useCallback(async () => {
        const file = importFile.trim();
        if (!file) { setImportNotice("请先填角色包路径（.tar.gz）"); return; }
        setImportBusy(true);
        setImportNotice("");
        try {
          const res = await fetch(`${API}/character/import`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ file }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setImportNotice(`已载入：${body.id}（${body.files} 个文件${body.backup ? `；原目录已备份到 ${body.backup}` : ""}）`);
          await loadCharacters();
        } catch (e) {
          setImportNotice(`载入失败：${String(e?.message || e)}`);
        } finally {
          setImportBusy(false);
        }
      }, [importFile, loadCharacters]);

      const runDataPackImport = useCallback(async () => {
        const file = dataPackFile.trim();
        if (!file) { setDataPackNotice("请先填数据整包路径（.zip / .tar.gz）"); return; }
        setDataPackBusy(true);
        setDataPackNotice("");
        try {
          const res = await fetch(`${API}/data-pack/import`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ file, password: dataPackPassword }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          const cur = body.current ? `${body.current.name}（${body.current.id}）` : "未切换";
          setDataPackNotice(`已导入数据整包：${body.files} 个文件；当前角色 ${cur}${body.backup ? `；原数据已备份到 ${body.backup}` : ""}`);
          await loadCharacters();
        } catch (e) {
          setDataPackNotice(`导入失败：${String(e?.message || e)}`);
        } finally {
          setDataPackBusy(false);
        }
      }, [dataPackFile, dataPackPassword, loadCharacters]);

      const personaPresetPicker = (style = {}) => {
        const active = (personaData?.presets ?? []).find((p) => p.id === personaData?.activePresetId);
        return h("div", { className: "scu-actions", style: { marginTop: "0", ...style } },
          h("span", { className: "scu-hint" }, "人格卡版本"),
          h("select", {
            className: "scu-input",
            style: { maxWidth: "420px" },
            value: personaData?.activePresetId || "",
            disabled: Boolean(personaPresetBusy),
            onChange: (e) => void switchPersonaPreset(e.target.value),
          },
            !(personaData?.presets ?? []).length ? h("option", { value: "" }, "暂无预设") : null,
            (personaData?.presets ?? []).map((p) => h("option", { key: p.id, value: p.id }, `${p.name}${p.readonly ? "（只读）" : ""}${p.active ? "（当前）" : ""}${p.note ? ` — ${p.note}` : ""}`))),
          active ? h("button", { type: "button", className: "scu-btn", disabled: Boolean(personaPresetBusy), onClick: () => void editPersonaPresetNote() }, "修改备注") : null,
          personaPresetNotice ? h("span", { className: "scu-hint" }, personaPresetNotice) : null,
          active ? h("div", { className: "scu-hint", style: { width: "100%" } }, `当前版本说明：${active.note || "（还没有备注）"} · ${active.chars || 0} 字`) : null);
      };

      const loadWatch = useCallback(async () => {
        try {
          const res = await fetch(`${API}/watch-history`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setWatchEntries(body.entries ?? []);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "watch") void loadWatch(); }, [tab, loadWatch]);

      const loadVoices = useCallback(async () => {
        try {
          const res = await fetch(`${API}/voice/voices`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) {
            setVoiceList(body.voices ?? []); setVoiceDefault(body.default ?? "");
            if (body.volumeDb !== undefined) {
              const db = normalizeClientDb(body.volumeDb);
              voiceVolumeDbRef.current = db;
              setVoiceVolumeDb(db);
            }
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "voice") void loadVoices(); }, [tab, loadVoices]);

      const loadVoicePacks = useCallback(async () => {
        try {
          const res = await fetch(`${API}/voice/packs`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setVoicePacksData(body);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "voice") void loadVoicePacks(); }, [tab, loadVoicePacks]);

      const loadSingVoices = useCallback(async () => {
        try {
          const res = await fetch(`${API}/sing/voices`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) {
            setSingVoiceList(body.voices ?? []); setSingVoiceCurrent(body.current ?? "");
            const db = normalizeClientDb(body.volumeDb ?? 0);
            singVolumeDbRef.current = db;
            setSingVolumeDb(db);
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "voice") void loadSingVoices(); }, [tab, loadSingVoices]);

      const loadDiagnosticsLogs = useCallback(async () => {
        try {
          const res = await fetch(`${API}/diagnostics/logs?lines=200`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) {
            setDiagLogs(body.lines ?? []);
            setDiagLogMeta({ recentErrors: body.recentErrors ?? [], log: body.log ?? null });
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "diag") void loadDiagnosticsLogs(); }, [tab, loadDiagnosticsLogs]);

      const loadEvalReport = useCallback(async () => {
        setEvalReportBusy(true);
        try {
          const res = await fetch(`${API}/eval/report`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setEvalReport(body);
        } catch {} finally { setEvalReportBusy(false); }
      }, []);

      useEffect(() => { if (tab === "diag") void loadEvalReport(); }, [tab, loadEvalReport]);

      const runEvalReport = useCallback(async () => {
        setEvalReportBusy(true);
        setEvalRunNotice("");
        try {
          const res = await fetch(`${API}/eval/run`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: "{}",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
          const s = body.summary;
          setEvalRunNotice(body.ok
            ? `评测完成：${s ? `${s.passed}/${s.total} 通过` : "已完成"}`
            : `评测有失败：${s ? `${s.failed}/${s.total} 失败` : "请查看报告"}`);
          await loadEvalReport();
        } catch (e) {
          setEvalRunNotice(`评测失败：${String(e?.message || e)}`);
        } finally { setEvalReportBusy(false); }
      }, [loadEvalReport]);

      const loadAlign = useCallback(async () => {
        try {
          const res = await fetch(`${API}/align`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setAlignData(body);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "align") void loadAlign(); }, [tab, loadAlign]);

      const loadBiliAccounts = useCallback(async () => {
        try {
          const res = await fetch(`${API}/bili/accounts`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setBiliAccounts(body);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "bili") void loadBiliAccounts(); }, [tab, loadBiliAccounts]);

      const loadSnowCandidates = useCallback(async () => {
        try {
          const res = await fetch(`${API}/snowluma/qq-candidates`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) {
            const list = body.candidates ?? [];
            setSnowCandidates(list);
            setSnowSelectedUin((prev) => {
              if (prev && list.some((c) => c.uin === prev)) return prev;
              const active = list.find((c) => c.active) ?? list.find((c) => c.loggedIn) ?? list[0];
              return active?.uin || "";
            });
          }
        } catch {}
      }, []);

      useEffect(() => { if (tab === "overview") void loadSnowCandidates(); }, [tab, loadSnowCandidates]);

      useEffect(() => {
        const qr = biliQr;
        if (!qr?.id || (qr.phase !== "waiting" && qr.phase !== "scanned")) return undefined;
        let stopped = false;
        const timer = setInterval(async () => {
          try {
            const res = await fetch(`${API}/bili/qr/poll?id=${encodeURIComponent(qr.id)}`, { cache: "no-store" });
            const r = await res.json().catch(() => ({}));
            if (stopped) return;
            if (r.status === "confirmed") {
              setBiliQr((prev) => ({ ...(prev ?? {}), phase: "confirmed", account: r.account || {} }));
              setBiliAccountNotice(`登录成功：${r.account?.name || r.account?.mid || ""}`);
              void loadBiliAccounts();
            } else if (r.status === "scanned") {
              setBiliQr((prev) => prev && prev.phase === "waiting" ? { ...prev, phase: "scanned" } : prev);
            } else if (["expired", "wrong-account", "failed"].includes(r.status)) {
              setBiliQr((prev) => ({ ...(prev ?? {}), phase: r.status, error: r.error || r.status }));
            }
          } catch {}
        }, 1500);
        return () => { stopped = true; clearInterval(timer); };
      }, [biliQr?.id, biliQr?.phase, loadBiliAccounts]);

      const loadKnowledgeFeedback = useCallback(async () => {
        try {
          const res = await fetch(`${API}/knowledge/feedback`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.ok) setKnowledgeFeedback(body.status ?? null);
        } catch {}
      }, []);

      useEffect(() => { if (tab === "knowledge") void loadKnowledgeFeedback(); }, [tab, loadKnowledgeFeedback]);

      const modules = data?.modules ?? [];
      const moduleCards = data?.moduleCards ?? modules;
      const schemaTabs = (schema?.tabs ?? []).filter((t) => !t.hidden);
      const activeTabDef = schemaTabs.find((t) => t.id === tab) ?? schemaTabs[0];
      const activeModuleId = ["qq", "bili", "voice", "pet", "diary", "knowledge", "painter", "memory"].includes(tab) ? tab : null;
      const activeModule = activeModuleId ? modules.find((m) => m.id === activeModuleId) : null;
      const activeModuleCard = tab === "snowluma" ? (moduleCards.find((m) => m.id === "snowluma") ?? null) : (activeModuleId ? moduleCards.find((m) => m.id === activeModuleId) : null);
      const allFields = (schema?.tabs ?? []).flatMap((t) => [
        ...(t.basic ?? []).flatMap((g) => g.fields.map((f) => ({ ...f, tab: t.id, tabLabel: t.label, group: g.id, groupTitle: g.title, section: "basic" }))),
        ...(t.advanced ?? []).flatMap((g) => g.fields.map((f) => ({ ...f, tab: t.id, tabLabel: t.label, group: g.id, groupTitle: g.title, section: "advanced" }))),
      ]);
      const fieldByPath = Object.fromEntries(allFields.map((f) => [f.path, f]));

      function settingValue(path) {
        if (String(path).startsWith("biliConfig.")) return getPath(data?.biliConfig, String(path).slice("biliConfig.".length));
        return getPath(data?.config, path);
      }

      function coerceDraft() {
        const out = {};
        for (const [path, raw] of Object.entries(draft)) {
          const field = fieldByPath[path];
          if (!field) { out[path] = raw; continue; }
          if (field.type === "switch") out[path] = Boolean(raw);
          else if (field.type === "list") out[path] = Array.isArray(raw) ? raw : String(raw ?? "").split(/[,\n，]+/).map((x) => x.trim()).filter(Boolean);
          else if (field.type === "number") {
            const n = raw === "" ? (field.nullable ? null : 0) : Number(raw);
            out[path] = n !== null && field.scale ? n * field.scale : n;
          }
          else if (field.type === "json") {
            if (typeof raw !== "string") out[path] = raw;
            else {
              try { out[path] = JSON.parse(raw); } catch { throw new Error(`${field.label} 不是有效 JSON`); }
            }
          } else out[path] = raw;
        }
        return out;
      }

      const QQ_CONNECTION_FIELDS = ["qq.wsUrl", "qq.httpUrl", "qq.accessToken", "qq.snowlumaHome", "qq.snowlumaLauncher", "qq.autoStartSnowLuma"];
      function qqConnectionChanged() {
        const cfg = data?.config;
        if (!cfg) return false;
        if (cfg.modules?.qq?.enabled === false || cfg.qq?.enabled === false) return false;
        for (const path of QQ_CONNECTION_FIELDS) {
          if (!Object.prototype.hasOwnProperty.call(draft, path)) continue;
          const raw = draft[path];
          if (path === "qq.accessToken") {
            if (String(raw ?? "") === "********") continue;
            if (String(raw ?? "") !== String(getPath(cfg, path) ?? "")) return true;
            continue;
          }
          if (path === "qq.autoStartSnowLuma") {
            if (Boolean(raw) !== Boolean(getPath(cfg, path))) return true;
            continue;
          }
          if (String(raw ?? "").trim() !== String(getPath(cfg, path) ?? "").trim()) return true;
        }
        return false;
      }

      async function saveSettings() {
        if (!Object.keys(draft).length) return;
        if (qqConnectionChanged() && !window.confirm("保存后将重新连接 SnowLuma 消息通道（WebSocket），当前正在进行的 QQ 回复会被打断。\n确定保存并重连吗？")) return;
        setSaving(true);
        setNotice("");
        try {
          const res = await fetch(`${API}/settings`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify(buildPatch(coerceDraft())),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setDraft({});
          setNotice(body.reconnected
            ? "已保存，QQ 已重新连接。"
            : body.reconnectRequired
              ? "已保存，但 QQ 重连失败，请手动重连。"
              : body.reloadRequired ? "已保存；需要重新加载 SurfCore 一体版插件后生效。"
                : (Array.isArray(body.reloaded) && body.reloaded.length ? "已保存，已自动重载生效。" : "已保存。"));
          await load();
        } catch (e) {
          setNotice("保存失败：" + String(e?.message || e));
        } finally {
          setSaving(false);
        }
      }

      async function resetQqSession(key, label) {
        if (!window.confirm(`给「${label}」换一条新会话？\n\n换完她会带一段交接接着聊；旧会话仍归档在 DSH 里，不会丢。`)) return;
        setQqSessionBusy(key);
        setQqSessionNotice("");
        try {
          const res = await fetch(`${API}/qq/session/reset`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ key }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setQqSessionNotice(`✓ 已给「${label}」换新会话`);
          await loadQqSessions();
          await load();
        } catch (e) {
          setQqSessionNotice(`✗ ${String(e?.message || e)}`);
        } finally {
          setQqSessionBusy("");
        }
      }

      async function runModuleAction(id, action) {
        const key = `${id}:${action}`;
        setActionBusy(key);
        setActionNotice("");
        try {
          const res = await fetch(`${API}/modules/${encodeURIComponent(id)}/${action}`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
          if (action === "check") setModuleChecks((prev) => ({ ...prev, [id]: body }));
          setActionNotice(body.ok
            ? (action === "check" ? `${id} 检查通过` : (body.message || `${id} 已处理`))
            : `${id}：${body.error || body.message || "需要关注"}`);
          await load();
        } catch (e) {
          setActionNotice("操作失败：" + String(e?.message || e));
        } finally {
          setActionBusy("");
        }
      }

      async function runCheckAll() {
        setActionBusy("all:check");
        setActionNotice("");
        try {
          const res = await fetch(`${API}/modules/check-all`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          const results = body.results ?? [];
          setModuleChecks(Object.fromEntries(results.map((r) => [r.id, r])));
          const passed = results.filter((r) => r.ok).length;
          setActionNotice(`检查完成：${passed}/${results.length} 通过`);
          await load();
        } catch (e) {
          setActionNotice("检查失败：" + String(e?.message || e));
        } finally {
          setActionBusy("");
        }
      }

      async function runStartAll() {
        setActionBusy("all:start");
        setActionNotice("");
        try {
          const res = await fetch(`${API}/modules/start-all`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          const results = body.results ?? [];
          const ok = results.filter((r) => r.ok).length;
          setActionNotice(`拉起/重新加载完成：${ok}/${results.length} 成功`);
          await load();
        } catch (e) {
          setActionNotice("拉起失败：" + String(e?.message || e));
        } finally {
          setActionBusy("");
        }
      }

      async function runRestartAll() {
        setActionBusy("all:restart");
        setActionNotice("");
        try {
          const res = await fetch(`${API}/modules/restart-all`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}",
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          const results = body.results ?? [];
          const ok = results.filter((r) => r.ok).length;
          setActionNotice(`一键重启完成：${ok}/${results.length} 成功`);
          await load();
        } catch (e) {
          setActionNotice("重启失败：" + String(e?.message || e));
        } finally {
          setActionBusy("");
        }
      }

      async function snowConnectSelected() {
        const uin = String(snowSelectedUin || "").trim();
        if (!uin) { setSnowNotice("请先刷新 QQ 列表并选择一个 QQ"); return; }
        setSnowBusy("connect");
        setSnowNotice(`正在连接 QQ ${uin}…`);
        try {
          const res = await fetch(`${API}/snowluma/connect-qq`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ uin }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setSnowNotice(`已连接 QQ：${body.account?.nickname || ""}（${body.account?.user_id || uin}）`);
          await load();
          await loadSnowCandidates();
        } catch (e) { setSnowNotice("连接失败：" + String(e?.message || e)); }
        finally { setSnowBusy(""); }
      }

      async function snowOpenWebui() {
        setSnowBusy("webui");
        setSnowNotice("正在打开 SnowLuma WebUI…");
        try {
          const res = await fetch(`${API}/snowluma/open-webui`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setSnowNotice(`已打开 SnowLuma WebUI：${body.url}`);
        } catch (e) { setSnowNotice("打开 WebUI 失败：" + String(e?.message || e)); }
        finally { setSnowBusy(""); }
      }

      async function runMigrationCheck() {
        try {
          const res = await fetch(`${API}/migration/check`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setMigrationInfo(body);
        } catch (e) {
          setMigrationInfo({ error: String(e?.message || e), checks: [] });
        }
      }

      async function saveDiary() {
        setDiaryNotice("");
        try {
          const res = await fetch(`${API}/diary`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ date: diaryDate, text: diaryText }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setDiaryText("");
          setDiaryNotice("已保存");
          await loadDiary();
        } catch (e) { setDiaryNotice("保存失败：" + String(e?.message || e)); }
      }

      async function deleteDiary(date) {
        try {
          const res = await fetch(`${API}/diary/delete`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ date }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setDiaryNotice("已删除");
          await loadDiary();
        } catch (e) { setDiaryNotice("删除失败：" + String(e?.message || e)); }
      }

      async function generateDiary() {
        setDiaryNotice("正在生成日记…");
        setDiaryGenerating(true);
        try {
          const res = await fetch(`${API}/diary/generate`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ date: diaryDate }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setDiaryNotice(body.pushed ? "已生成并提交 QQ 推送" : "已生成日记");
          await loadDiary();
        } catch (e) { setDiaryNotice("生成失败：" + String(e?.message || e)); }
        finally { setDiaryGenerating(false); }
      }

      async function saveMemory() {
        setMemoryNotice("");
        try {
          const res = await fetch(`${API}/memory/add`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ title: memoryTitle, text: memoryText, tags: ["manual"], importance: 60 }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setMemoryTitle("");
          setMemoryText("");
          setMemoryNotice("已写入长期记忆");
          await loadMemory();
        } catch (e) { setMemoryNotice("保存失败：" + String(e?.message || e)); }
      }

      async function removeMemory(id) {
        try {
          const res = await fetch(`${API}/memory/remove`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ id }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setMemoryNotice("已删除");
          await loadMemory();
        } catch (e) { setMemoryNotice("删除失败：" + String(e?.message || e)); }
      }

      async function actVector(action) {
        setVectorBusy(action);
        setVectorNotice(action === "rebuild" ? "正在重建向量索引…" : "正在整理向量记忆…");
        try {
          const res = await fetch(`${API}/vector-memory`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ action }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setVectorNotice(`已处理：新增 ${body.added ?? 0}，编码 ${body.embedded ?? 0}`);
          await loadVector();
        } catch (e) { setVectorNotice("操作失败：" + String(e?.message || e)); }
        finally { setVectorBusy(""); }
      }

      async function switchCharacter(id) {
        try {
          const res = await fetch(`${API}/characters`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ action: "load", id }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setCharacterNotice("已切换角色");
          await loadCharacters();
        } catch (e) { setCharacterNotice("切换失败：" + String(e?.message || e)); }
      }

      async function characterAction(action, extra = {}) {
        try {
          const res = await fetch(`${API}/characters`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ action, ...extra }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setCharacterNotice(`${action} 完成`);
          await loadCharacters();
        } catch (e) { setCharacterNotice(`${action} 失败：` + String(e?.message || e)); }
      }

      function selectPersonaLayer(layer, scene = "qq-group") {
        setPersonaLayer(layer);
        if (layer === "scene") setPersonaScene(scene);
        const layers = personaData?.layers ?? {};
        setPersonaText(layer === "scene" ? (layers.scenes?.[scene]?.text ?? "") : (layers[layer]?.text ?? ""));
      }

      async function savePersona() {
        try {
          const res = await fetch(`${API}/persona`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ layer: personaLayer, scene: personaLayer === "scene" ? personaScene : "", text: personaText }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setCharacterNotice(`已保存人格层：${personaLayer}`);
          await loadCharacters();
          selectPersonaLayer(personaLayer, personaScene);
        } catch (e) { setCharacterNotice("人格保存失败：" + String(e?.message || e)); }
      }

      async function createCharacter() {
        if (!newCharacterName.trim()) { setCharacterNotice("先填角色名"); return; }
        try {
          const res = await fetch(`${API}/characters`, {
            method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ action: "create", name: newCharacterName.trim(), personaText: newCharacterPersona, load: true }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setCharacterNotice("角色已创建并加载");
          setNewCharacterName("");
          setNewCharacterPersona("");
          await loadCharacters();
        } catch (e) { setCharacterNotice("创建失败：" + String(e?.message || e)); }
      }

      async function testNotify() {
        setNotifyTestNotice("正在发送测试通知…");
        try {
          const res = await fetch(`${API}/notify/test`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ text: "这是一条测试通知 ✓" }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setNotifyTestNotice("测试通知已发送");
        } catch (e) { setNotifyTestNotice("测试失败：" + String(e?.message || e)); }
      }

      async function claimKnowledgeFeedback() {
        setKnowledgeNotice("正在连接梗维基…");
        try {
          const res = await fetch(`${API}/knowledge/feedback/claim`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ contact: getPath(data?.config, "knowledge.feedbackContact") || "", nickname: getPath(data?.config, "knowledge.feedbackNickname") || "" }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setKnowledgeNotice("已连接梗维基" + (body.expiresAt ? `，有效期至 ${body.expiresAt}` : ""));
          await loadKnowledgeFeedback();
        } catch (e) { setKnowledgeNotice("连接失败：" + String(e?.message || e)); }
      }

      function settingInput(s) {
        const current = draft[s.key] !== undefined ? draft[s.key] : getPath(data?.config, s.key);
        const set = (value) => setDraft((prev) => ({ ...prev, [s.key]: value }));
        if (s.kind === "switch") {
          return h("input", { type: "checkbox", checked: Boolean(current), onChange: (e) => set(e.target.checked) });
        }
        if (s.kind === "list") {
          const text = Array.isArray(current) ? current.join(", ") : String(current ?? "");
          return h("input", { className: "scu-input", value: text, onChange: (e) => set(e.target.value), placeholder: "多个值用逗号分隔" });
        }
        return h("input", { className: "scu-input", value: current == null ? "" : String(current), onChange: (e) => set(e.target.value) });
      }

      function fieldCurrent(field) {
        if (Object.prototype.hasOwnProperty.call(draft, field.path)) return draft[field.path];
        return settingValue(field.path);
      }

      function updateField(field, value) {
        setDraft((prev) => {
          const next = { ...prev };
          if (value === undefined) delete next[field.path];
          else next[field.path] = value;
          return next;
        });
      }

      function fieldControl(field) {
        const value = fieldCurrent(field);
        if (field.path === "voice.defaultVoice" && voiceList.length) {
          const cur = value == null ? "" : String(value);
          return h("select", { className: "scu-input", value: cur, onChange: (e) => updateField(field, e.target.value) },
            h("option", { value: "" }, `跟随语音包默认${voiceDefault ? `（${localVoiceLabel(voiceDefault)}）` : ""}`),
            orderedVoices(voiceList).map((v) => h("option", { key: v.id, value: v.id, title: v.desc || "" }, localVoiceLabel(v.id, v.desc))));
        }
        if (field.type === "switch") {
          return h("input", { type: "checkbox", checked: Boolean(value), onChange: (e) => updateField(field, e.target.checked) });
        }
        if (field.type === "select") {
          return h("select", { className: "scu-input", value: value == null ? "" : String(value), onChange: (e) => updateField(field, e.target.value) },
            (field.options ?? []).map(([v, label]) => h("option", { key: v, value: v }, label)));
        }
        if (field.type === "list") {
          const text = Array.isArray(value) ? value.join(", ") : String(value ?? "");
          return h("input", { className: "scu-input", value: text, placeholder: "多个值用逗号分隔", onChange: (e) => updateField(field, e.target.value) });
        }
        if (field.type === "json") {
          const text = typeof value === "string" ? value : JSON.stringify(value ?? null, null, 2);
          return h("textarea", { className: "scu-input", rows: 4, value: text, onChange: (e) => updateField(field, e.target.value) });
        }
        if (field.type === "textarea") {
          return h("textarea", { className: "scu-input", rows: field.rows || 4, value: value == null ? "" : String(value), onChange: (e) => updateField(field, e.target.value) });
        }
        if (field.type === "password") {
          const set = Boolean(data?.config?.qq?.accessTokenSet);
          return h("input", {
            className: "scu-input",
            type: "password",
            value: draft[field.path] ?? "",
            placeholder: set ? "已设置（留空保持不变）" : "未设置",
            onChange: (e) => {
              const v = e.target.value;
              setDraft((prev) => {
                const next = { ...prev };
                if (v === "") delete next[field.path];
                else next[field.path] = v;
                return next;
              });
            },
          });
        }
        if (field.type === "number") {
          const shown = field.scale && value != null && value !== "" ? Number(value) / field.scale : value;
          return h("input", {
            className: "scu-input",
            type: "number",
            min: field.min == null ? undefined : (field.scale ? field.min / field.scale : field.min),
            max: field.max == null ? undefined : (field.scale ? field.max / field.scale : field.max),
            step: field.scale ? (field.step ?? 1) : field.step,
            value: shown == null ? "" : String(shown),
            placeholder: field.nullable ? "留空=不限" : "",
            onChange: (e) => updateField(field, e.target.value),
          });
        }
        return h("input", { className: "scu-input", value: value == null ? "" : String(value), onChange: (e) => updateField(field, e.target.value) });
      }

      function fieldRow(field) {
        if (field.path === "voice.defaultVoice") return null;
        return h("div", { className: "scu-field", key: field.path },
          h("div", { className: "scu-field-label" },
            field.label,
            field.restart ? h("span", { className: "scu-badge" }, "需重载") : null,
            field.secret && data?.config?.qq?.accessTokenSet ? h("span", { className: "scu-secret-state" }, "已设置") : null),
          fieldControl(field),
          field.hint ? h("div", { className: "scu-hint" }, field.hint) : null);
      }

      function usageCards() {
        const usage = data?.budget?.usage ?? {};
        const scopes = [["total", "总用量"], ["qq", "QQ"], ["bili", "B站"], ["other", "其他"]];
        return h("div", { className: "scu-grid" }, scopes.map(([key, label]) => h("div", { className: "scu-stat", key },
          h("div", { className: "scu-hint" }, label),
          h("div", { className: "n" }, `¥${Number(usage[key]?.cost || 0).toFixed(4)}`),
          h("div", { className: "scu-hint" }, `${usage[key]?.tokens ?? 0} tokens`))));
      }

      function qqSessionsCard() {
        const list = Array.isArray(qqSessions) ? qqSessions : [];
        const fmtTok = (n) => {
          const v = Number(n) || 0;
          if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
          if (v >= 1000) return `${(v / 1000).toFixed(1)}K`;
          return String(Math.round(v));
        };
        const fmtTime = (t) => {
          const n = Number(t) || 0;
          if (!n) return "—";
          try { return new Date(n).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); }
          catch { return "—"; }
        };
        const labelOf = (c) => {
          const k = String(c?.key || "");
          if (k.startsWith("group:")) return `群 ${k.slice(6)}`;
          if (k.startsWith("private:")) return `私聊 ${k.slice(8)}`;
          return k || "未命名会话";
        };
        return h("div", { className: "scu-card" },
          h("h4", null, "手动换会话"),
          h("div", { className: "scu-hint" }, `当前 ${list.length} 个 QQ 会话。点「换个新会话」会换一段干净的对话上下文，旧会话仍归档在 DSH 里。`),
          qqSessionNotice ? h("div", { className: qqSessionNotice.startsWith("✗") ? "scu-err" : "scu-hint", style: { marginTop: "8px" } }, qqSessionNotice) : null,
          list.length ? h("table", { className: "scu-table", style: { marginTop: "10px" } },
            h("thead", null, h("tr", null,
              h("th", null, "会话"), h("th", null, "上下文 / 换线"), h("th", null, "轮数"), h("th", null, "上次回复"), h("th", null, ""))),
            h("tbody", null, list.map((c) => {
              const label = labelOf(c);
              const busy = qqSessionBusy === c.key;
              return h("tr", { key: c.key },
                h("td", null, label),
                h("td", { title: c.contextWindow ? `窗口 ${c.contextWindow} · 来源 ${c.contextSource || "—"}` : (c.contextSource || "") }, c.contextLimit > 0 ? `${fmtTok(c.contextTokens)} / ${fmtTok(c.contextLimit)}` : fmtTok(c.contextTokens)),
                h("td", null, String(c.turnsSinceRoll ?? 0)),
                h("td", null, fmtTime(c.lastReplyAt)),
                h("td", null, h("button", {
                  type: "button",
                  className: "scu-btn",
                  disabled: Boolean(qqSessionBusy),
                  onClick: () => void resetQqSession(c.key, label),
                }, busy ? "换会话中…" : "换个新会话")));
            }))) : h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "还没有 QQ 会话记录。"),
          h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "「换会话」只是换一段干净的对话上下文（省钱），记忆卡不会丢；旧会话仍然归档在 DSH 里。"),
          h("div", { className: "scu-actions" }, h("button", { type: "button", className: "scu-btn", onClick: () => void loadQqSessions() }, "刷新会话列表")));
      }

      function qqModeFieldsCard(title, prefix, disabledPrefixes = []) {
        const fields = allFields.filter((f) => f.path.startsWith(prefix));
        if (!fields.length) return null;
        const isOff = (f) => disabledPrefixes.some((p) => f.path.startsWith(p));
        const mainFields = fields.filter((f) => !isOff(f));
        const offFields = fields.filter(isOff);
        const offOpen = Boolean(replyOffOpen[prefix]);
        return h("div", { className: "scu-card" },
          h("h4", null, title),
          h("div", { className: "scu-fields" }, mainFields.map(fieldRow)),
          offFields.length ? h("div", null,
            h("div", { className: "scu-actions", style: { marginTop: "8px" } },
              h("button", { type: "button", className: "scu-btn", onClick: () => setReplyOffOpen((prev) => ({ ...prev, [prefix]: !prev[prefix] })) },
                offOpen ? "收起未启用设置" : `展开未启用设置（${offFields.length} 项）`)),
            offOpen ? h("div", { className: "scu-fields" }, offFields.map(fieldRow)) : null) : null);
      }

      function qqReplyModesView() {
        const modeField = fieldByPath["advanced.socialV2.conversation.mode"];
        const perGroupField = fieldByPath["advanced.socialV2.conversation.perGroup"];
        if (!modeField || !perGroupField) return null;
        const mode = String(fieldCurrent(modeField) ?? "");
        const perGroupRaw = fieldCurrent(perGroupField);
        const perGroup = perGroupRaw && typeof perGroupRaw === "object" && !Array.isArray(perGroupRaw) ? perGroupRaw : {};
        const whitelist = Array.isArray(data?.config?.qq?.allowGroups) ? data.config.qq.allowGroups : [];
        const groups = [...new Set(whitelist.map((x) => String(x ?? "").trim()).filter((x) => /^\d+$/.test(x)))];
        const setGroupMode = (gid, v) => {
          const next = { ...perGroup };
          if (v === "") delete next[gid]; else next[gid] = v;
          updateField(perGroupField, next);
        };
        const defaultLabel = mode === "free" ? "自由回复模式" : (mode === "silent" ? "静默模式" : "保守回复模式");
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "群回复模式"),
            h("div", { className: "scu-hint" }, "自动读取 QQ 群白名单（qq.allowGroups）：有多少个群就列多少条，每个群单独选回复模式；没单独设置的群用默认模式。"),
            h("div", { className: "scu-field" },
              h("div", { className: "scu-field-label" }, "默认回复模式"),
              h("select", { className: "scu-input", value: mode, onChange: (e) => updateField(modeField, e.target.value) },
                (modeField.options ?? []).map(([v, label]) => h("option", { key: v, value: v }, label)))),
            groups.length
              ? h("div", { className: "scu-fields" }, groups.map((gid) => h("div", { className: "scu-field", key: gid },
                  h("div", { className: "scu-field-label" }, `群 ${gid}`),
                  h("select", { className: "scu-input", value: perGroup[gid] ?? "", onChange: (e) => setGroupMode(gid, e.target.value) },
                    h("option", { value: "" }, `跟随默认（${defaultLabel}）`),
                    h("option", { value: "free" }, "自由回复模式"),
                    h("option", { value: "conservative" }, "保守回复模式"),
                    h("option", { value: "silent" }, "静默模式")))))
              : h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "白名单里还没有群：先到「管理员与白名单」的 QQ 群白名单里加群。")),
          simpleMode ? null : qqModeFieldsCard("自由回复模式参数", "advanced.socialV2.free.", ["advanced.socialV2.free.localFilter", "advanced.socialV2.free.fishGuard."]),
          simpleMode ? null : qqModeFieldsCard("保守回复模式参数", "advanced.socialV2.conservative.", ["advanced.socialV2.conservative.localFilter"]));
      }

      function schemaTabView(tabDef) {
        const basicGroups = (tabDef?.basic ?? [])
          .map((g) => ({ ...g, fields: (g.fields ?? []).filter((f) => !f.hidden && (!simpleMode || f.simple !== false)) }))
          .filter((g) => !simpleMode || (g.fields?.length ?? 0) > 0);
        const advancedGroups = simpleMode
          ? (tabDef?.advanced ?? [])
            .map((g) => ({ ...g, fields: (g.fields ?? []).filter((f) => !f.hidden && f.simple === true) }))
            .filter((g) => g.fields.length > 0)
          : (tabDef?.advanced ?? [])
            .map((g) => ({ ...g, fields: (g.fields ?? []).filter((f) => !f.hidden) }))
            .filter((g) => g.fields.length > 0);
        const basicCount = basicGroups.reduce((n, g) => n + (g.fields?.length ?? 0), 0);
        let extra = null;
        const pageView = PAGE_VIEWS[tab];
        if (pageView) extra = pageView(activeModule);
        else if (tab === "pet") {
          if (petConfig) extra = h("div", { className: "scu-card" }, h(petConfig, {}));
          else if (petUiError) extra = h("div", { className: "scu-card" }, h("h4", null, "桌宠设置加载失败"), h("div", { className: "scu-err" }, petUiError));
          else extra = h("div", { className: "scu-card" }, h("div", { className: "scu-hint" }, "桌宠设置组件加载中，或桌宠未就绪。"));
        }
        return h("div", null,
          activeModuleCard ? overviewModuleCard(activeModuleCard) : null,
          tab === "qq" ? qqReplyModesView() : null,
          tab === "qq" ? qqSessionsCard() : null,
          basicCount > 0
            ? basicGroups.map((g) => h("div", { className: "scu-card", key: g.id },
                h("h4", null, g.title),
                g.fields.length ? h("div", { className: "scu-fields" }, g.fields.map(fieldRow)) : h("div", { className: "scu-hint" }, "暂无基础设置。")))
            : (simpleMode && advancedGroups.length ? null : h("div", { className: "scu-card" }, h("div", { className: "scu-hint" }, tabDef?.description || "暂无基础设置。"))),
          extra,
          tab === "budget" ? h("div", { className: "scu-card" }, h("h4", null, "今日用量"), usageCards()) : null,
          simpleMode
            ? (advancedGroups.length ? h("div", { className: "scu-card" },
                h("h4", null, "常用高级设置"),
                h("div", { className: "scu-hint" }, "只显示常用项；更多参数可在“全部参数”搜索，或切到高级模式。"),
                advancedGroups.map((g) => h("div", { key: g.id, style: { marginTop: "10px" } },
                  h("h4", null, g.title),
                  h("div", { className: "scu-fields" }, g.fields.map(fieldRow))))) : null)
            : h("div", { className: "scu-card" },
                h("h4", null, "高级设置"),
                h("div", { className: "scu-hint" }, advancedGroups.length
                  ? "旧 SurfCore 的高级项按分组放在这里，点击展开。"
                  : "暂无已迁入高级设置。"),
                advancedGroups.length ? h("div", { className: "scu-actions", style: { marginTop: "6px" } },
                  h("button", { type: "button", className: "scu-btn", onClick: () => setAdvOpen((v) => !v) }, advOpen ? "收起高级设置" : "展开高级设置")) : null,
                advOpen && advancedGroups.length ? advancedGroups.map((g) => h("div", { key: g.id, style: { marginTop: "10px" } },
                  h("h4", null, g.title),
                  g.fields.length ? h("div", { className: "scu-fields" }, g.fields.map(fieldRow)) : h("div", { className: "scu-hint" }, "该分组暂无已迁入字段。"))) : null));
      }

      function legacyList() {
        return h("ul", { className: "scu-legacy-list" }, (schema?.legacyNotMigrated ?? []).map((text, i) => h("li", { key: i }, text)));
      }

      function allParamsSearch() {
        const query = search.trim().toLowerCase();
        const filtered = query
          ? allFields.filter((f) => `${f.label} ${f.hint ?? ""} ${f.path} ${f.tabLabel} ${f.groupTitle}`.toLowerCase().includes(query))
          : [];
        return h("div", null,
          h("div", { className: "scu-hint" }, "输入关键词搜索全部参数（字段名、路径、说明或分组）；默认不展开，避免和上面的设置重复。"),
          h("input", { className: "scu-search", value: search, placeholder: "搜索字段…", onChange: (e) => setSearch(e.target.value) }),
          query
            ? (filtered.length
                ? h("div", { className: "scu-fields" }, filtered.map((f) => h("div", { className: "scu-field", key: f.path },
                    h("div", { className: "scu-field-label" }, f.label, h("span", { className: "scu-badge" }, f.tabLabel + " · " + f.groupTitle)),
                    fieldControl(f),
                    f.hint ? h("div", { className: "scu-hint" }, f.hint) : null)))
                : h("div", { className: "scu-hint" }, "没有匹配字段。"))
            : h("div", { className: "scu-hint" }, `共 ${allFields.length} 个字段，输入关键词开始搜索。`));
      }

      function moduleCard(m) {
        return h("div", { className: m.id === "snowluma" ? "scu-card scu-card-wide" : "scu-card", key: m.id },
          h("h4", null, m.title, h("span", { className: "scu-pill " + stateClass(m.state) }, moduleLabel(m.state)), h("span", { className: "scu-badge" }, m.external ? "外部运行" : "DSH 内运行")),
          h("div", { className: "scu-hint" }, m.status?.detail || m.description || ""),
          m.error ? h("div", { className: "scu-err", style: { marginTop: "6px" } }, m.error) : null);
      }

      function overviewModuleCard(m) {
        const check = moduleChecks[m.id];
        const act = m.action || "start";
        const busyCheck = actionBusy === `${m.id}:check`;
        const busyAct = actionBusy === `${m.id}:${act}`;
        const failed = check?.checks?.filter((c) => !c.ok && !c.optional) ?? [];
        return h("div", { className: m.id === "snowluma" ? "scu-card scu-card-wide" : "scu-card", key: m.id, style: m.id === "snowluma" ? { gridColumn: "1 / -1", minWidth: 0 } : undefined },
          h("h4", null, m.title, h("span", { className: "scu-pill " + stateClass(m.state) }, moduleLabel(m.state)), h("span", { className: "scu-badge" }, m.external ? "外部运行" : "DSH 内运行")),
          h("div", { className: "scu-hint" }, m.status?.detail || m.description || ""),
          m.error ? h("div", { className: "scu-err" }, m.error) : null,
          check ? h("div", { className: check.ok ? "scu-hint" : "scu-err" }, check.ok ? "检查通过" : `需关注：${failed.map((c) => c.name).join("、") || check.error || "请查看检查详情"}`) : null,
          check ? h("details", { className: "scu-hint" }, h("summary", null, "检查详情"), h("ul", { className: "scu-legacy-list" }, (check.checks ?? []).map((c, i) => h("li", { key: i }, `${c.ok ? "✓" : "✗"} ${c.name}：${c.detail}`)))) : null,
          h("div", { className: "scu-actions" },
            h("button", { type: "button", className: "scu-btn", disabled: busyCheck, onClick: () => void runModuleAction(m.id, "check") }, busyCheck ? "检查中…" : "检查"),
            h("button", { type: "button", className: "scu-btn", disabled: busyAct, onClick: () => void runModuleAction(m.id, act) }, busyAct ? "处理中…" : (act === "reload" ? "重新加载" : "拉起"))),
          m.id === "snowluma" ? h("div", { style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px solid var(--dsw-alias-border-l1)" } },
            h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", marginBottom: "8px" } },
              h("span", { style: { fontSize: "13px", fontWeight: 600 } }, m.status?.connected
                ? `QQ 连接：已连接${m.status?.account?.nickname ? ` · ${m.status.account.nickname}` : ""}${m.status?.account?.user_id ? `（${m.status.account.user_id}）` : ""}`
                : "QQ 连接：未连接"),
              h("span", { className: "scu-hint", style: { margin: 0 } }, m.status?.webuiOnline ? "SnowLuma WebUI 在线" : "SnowLuma WebUI 未运行")),
            h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" } },
              h("label", { style: { display: "flex", alignItems: "center", gap: "6px", flex: "1 1 340px", minWidth: "260px" } },
                h("span", { className: "scu-hint", style: { margin: 0, whiteSpace: "nowrap" } }, "选择 QQ"),
                h("select", { className: "scu-input", value: snowSelectedUin, onChange: (e) => setSnowSelectedUin(e.target.value), style: { flex: "1 1 auto", minWidth: "220px", maxWidth: "480px" } },
                  snowCandidates.length ? snowCandidates.map((c) => h("option", { key: c.uin, value: c.uin },
                    `${c.account?.nickname || c.uin}（${c.uin}） · ${c.wsOnline ? "WS在线" : "WS离线"}${c.loggedIn ? " · 已登录" : ""}`)) : h("option", { value: "" }, "没有 QQ 候选"))),
              h("div", { style: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" } },
                h("button", { type: "button", className: "scu-btn", disabled: Boolean(snowBusy), onClick: () => void loadSnowCandidates() }, "刷新 QQ 列表"),
                h("button", { type: "button", className: "scu-btn", disabled: Boolean(snowBusy) || !snowSelectedUin, onClick: () => void snowConnectSelected() }, snowBusy === "connect" ? "连接中…" : "连接所选 QQ"),
                h("button", { type: "button", className: "scu-btn", disabled: Boolean(snowBusy), onClick: () => void snowOpenWebui() }, snowBusy === "webui" ? "打开中…" : "打开 SnowLuma WebUI"))),
            snowNotice ? h("div", { className: "scu-hint" }, snowNotice) : null) : null);
      }

      function overview() {
        const overviewTab = schemaTabs.find((t) => t.id === "overview");
        const globalFields = (overviewTab?.basic ?? []).flatMap((g) => g.fields);
        const checkList = Object.values(moduleChecks);
        const passed = checkList.filter((x) => x.ok).length;
        const externalCount = moduleCards.filter((m) => m.external).length;
        const summary = checkList.length
          ? `最近检查：通过 ${passed} / ${checkList.length}，需关注 ${checkList.length - passed}，外部模块 ${externalCount} 个`
          : `外部模块 ${externalCount} 个`;
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "一键操作"),
            h("div", { className: "scu-actions" },
            h("button", { type: "button", className: "scu-btn primary", disabled: Boolean(actionBusy), onClick: () => void runCheckAll() }, actionBusy === "all:check" ? "检查中…" : "一键检查全部"),
            h("button", { type: "button", className: "scu-btn primary", disabled: Boolean(actionBusy), onClick: () => void runStartAll() }, actionBusy === "all:start" ? "处理中…" : "一键拉起全部"),
            h("button", { type: "button", className: "scu-btn", disabled: Boolean(actionBusy), onClick: () => void runRestartAll() }, actionBusy === "all:restart" ? "重启中…" : "一键重启全部"),
              h("span", { className: "scu-hint" }, summary),
              actionNotice ? h("span", { className: "scu-hint" }, actionNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, "模块状态"),
            h("div", { className: "scu-grid" }, moduleCards.map(overviewModuleCard))),
          h("div", { className: "scu-card" },
            h("h4", null, "全局设置"),
            h("div", { className: "scu-hint" }, "模块总开关统一放这里；修改后需重新加载对应模块。"),
            globalFields.length
              ? h("div", { className: "scu-fields", style: { marginTop: "8px" } }, globalFields.map(fieldRow))
              : h("div", { className: "scu-hint" }, "设置 schema 加载中…"),
            h("div", { className: "scu-hint", style: { marginTop: "8px" } }, `数据目录：${data?.dataDir || ""}`),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", onClick: () => void runMigrationCheck() }, "迁移检查"),
              migrationInfo ? h("span", { className: "scu-hint" }, migrationInfo.error
                ? `迁移检查失败：${migrationInfo.error}`
                : `迁移检查：${(migrationInfo.checks ?? []).filter((c) => c.ok).length}/${(migrationInfo.checks ?? []).length} 通过${migrationInfo.manifestExists ? " · 有迁移清单" : ""}`) : null)),
          h("div", { className: "scu-card" }, h("h4", null, "全部参数"), allParamsSearch()),
          h("div", { className: "scu-card" }, h("h4", null, "未迁入旧设置"), h("div", { className: "scu-hint" }, "已移除的无效字段与旧设置未迁入项："), legacyList()),
          h("div", { className: "scu-card" }, h("h4", null, "全局诊断"),
            h("pre", { className: "scu-code", style: { margin: 0, whiteSpace: "pre-wrap" } },
              JSON.stringify({ dataDir: data?.dataDir, counts: data?.counts, at: data?.at, modules: moduleCards.map((m) => ({ id: m.id, state: m.state, external: Boolean(m.external) })) }, null, 2))));
      }

      function moduleView(m, showSettings = true) {
        if (!m) return h("div", { className: "scu-hint" }, "模块尚未注册。");
        return h("div", null,
          moduleCard(m),
          showSettings ? h("div", { className: "scu-card" },
              h("h4", null, "配置项"),
              (m.settings ?? []).length
                ? h("table", { className: "scu-table" },
                    h("thead", null, h("tr", null, h("th", null, "设置"), h("th", null, "值"))),
                    h("tbody", null, m.settings.map((s) => h("tr", { key: s.key },
                      h("td", null, s.label),
                      h("td", null, settingInput(s))))))
                : h("div", { className: "scu-hint" }, "模块尚未声明设置项。")) : null,
          h("div", { className: "scu-card" },
            h("h4", null, "状态"),
            h("pre", { className: "scu-code", style: { margin: 0, whiteSpace: "pre-wrap" } }, JSON.stringify(m.status ?? {}, null, 2))));
      }

      function diaryView(m) {
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "手动补写"),
            h("div", { className: "scu-hint" }, "日记只作为日记保存和展示，不会进入聊天 prompt，也不包含情绪状态机。"),
            h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "日期",
              h("input", { type: "date", className: "scu-input", value: diaryDate, onChange: (e) => setDiaryDate(e.target.value) })),
            h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "内容",
              h("textarea", { className: "scu-input", rows: 4, value: diaryText, onChange: (e) => setDiaryText(e.target.value) })),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", onClick: () => void saveDiary(), disabled: !diaryText.trim() }, "保存日记"),
              h("button", { type: "button", className: "scu-btn", onClick: () => void generateDiary(), disabled: diaryGenerating }, diaryGenerating ? "生成中…" : "生成日记"),
              diaryNotice ? h("span", { className: "scu-hint" }, diaryNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, `历史日记（${diaryEntries.length}）`),
            diaryEntries.length
              ? diaryEntries.map((entry) => h("div", { key: entry.date, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
                  h("div", { className: "scu-actions", style: { marginTop: 0 } },
                    h("strong", null, entry.date),
                    h("button", { type: "button", className: "scu-btn", onClick: () => void deleteDiary(entry.date) }, "删除")),
                  h("div", { style: { whiteSpace: "pre-wrap", marginTop: "4px" } }, entry.text)))
              : h("div", { className: "scu-hint" }, "暂无日记")),
          );
      }

      function memoryView(m) {
        const g = growthData?.growth || {};
        const growthLines = [];
        if (Array.isArray(g.preferences) && g.preferences.length) growthLines.push(`偏好：${g.preferences.map((x) => x.text).join("；")}`);
        if (Array.isArray(g.habits) && g.habits.length) growthLines.push(`习惯：${g.habits.map((x) => x.text).join("；")}`);
        if (g.phase?.text) growthLines.push(`最近阶段：${g.phase.text}`);
        const relEntries = Object.entries(g.relationships || {}).filter(([, v]) => v?.text);
        if (relEntries.length) growthLines.push(`关系：${relEntries.map(([k, v]) => `${k}：${v.text}`).join("；")}`);
        const mood = moodData?.mood || {};
        const moodLabel = (moodData?.labels && moodData.labels[mood.mood]) || mood.mood || "平静";
        const biliItems = Array.isArray(biliGrowthData?.items) ? biliGrowthData.items : [];
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "成长档案"),
            h("div", { className: "scu-hint" }, growthData?.enabled === false ? "成长档案已关闭（当前不注入提示词）。" : "由每周记忆复核根据重复证据更新；只影响表达倾向，不改核心人格。"),
            growthLines.length
              ? h("div", { style: { whiteSpace: "pre-wrap", marginTop: "8px" } }, growthLines.join("\n"))
              : h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "暂无成长记录"),
            g.updatedAt ? h("div", { className: "scu-hint" }, `更新于 ${g.updatedAt}`) : null,
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(growthBusy), onClick: () => void resetGrowth() }, growthBusy ? "重置中…" : "重置成长档案"),
              growthNotice ? h("span", { className: "scu-hint" }, growthNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, "短期情绪"),
            h("div", { className: "scu-hint" }, moodData?.enabled === false ? "短期情绪已关闭。" : "只影响当前语气，几小时后自动衰减；不写入长期人格/记忆。"),
            h("div", { style: { marginTop: "8px" } }, moodData?.enabled === false
              ? "已关闭"
              : `${moodLabel}${mood.intensity > 0 ? `（强度 ${mood.intensity}${mood.reason ? ` · ${mood.reason}` : ""}）` : ""}`),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(moodBusy), onClick: () => void resetMood() }, moodBusy ? "清空中…" : "清空情绪"),
              moodNotice ? h("span", { className: "scu-hint" }, moodNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, `B站见闻卡（${biliItems.length}）`),
            h("div", { className: "scu-hint" }, "看完视频提炼的见闻/成长卡；每周反思用，独立于主记忆卡。"),
            biliItems.length
              ? h("div", { style: { marginTop: "8px" } }, biliItems.slice(0, 12).map((item) => h("div", { key: item.id, style: { padding: "6px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
                  h("div", null, `[${item.theme || "生活"}] ${item.text}`),
                  h("div", { className: "scu-hint" }, [item.title, item.up, item.bvid].filter(Boolean).join(" / ")))))
              : h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "暂无见闻卡"),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(biliGrowthBusy), onClick: () => void resetBiliGrowth() }, biliGrowthBusy ? "清空中…" : "清空见闻卡"),
              biliGrowthNotice ? h("span", { className: "scu-hint" }, biliGrowthNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, "向量记忆", h("span", { className: "scu-pill " + (vectorData?.service?.ok ? "ok" : "") }, vectorData?.service?.ok ? "服务可用" : "服务不可用")),
            vectorData
              ? h("div", { className: "scu-hint" }, `记录 ${vectorData.records ?? 0} · 已索引 ${vectorData.indexed ?? 0} · 待编码 ${vectorData.pending ?? 0} · 模型 ${vectorData.model || "—"}`)
              : h("div", { className: "scu-hint" }, "正在读取向量记忆状态…"),
            vectorData && !vectorData.service?.ok ? h("div", { className: "scu-err" }, `Embedding 服务不可用：${vectorData.service?.error || "未配置"}`) : null,
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(vectorBusy), onClick: () => void actVector("maintain") }, vectorBusy === "maintain" ? "整理中…" : "立即整理"),
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(vectorBusy), onClick: () => void actVector("rebuild") }, vectorBusy === "rebuild" ? "重建中…" : "重建索引"),
              vectorNotice ? h("span", { className: "scu-hint" }, vectorNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, "手动记一条长期记忆"),
            h("div", { className: "scu-hint" }, "写入当前角色的 memory-card.json，来源标记为 manual。"),
            h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "标题",
              h("input", { className: "scu-input", value: memoryTitle, onChange: (e) => setMemoryTitle(e.target.value) })),
            h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "内容",
              h("textarea", { className: "scu-input", rows: 3, value: memoryText, onChange: (e) => setMemoryText(e.target.value) })),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", onClick: () => void saveMemory(), disabled: !memoryText.trim() }, "写入记忆"),
              memoryNotice ? h("span", { className: "scu-hint" }, memoryNotice) : null)),
          h("div", { className: "scu-card" },
            h("h4", null, `手动记忆（${memoryManual.length}）`),
            memoryManual.length
              ? memoryManual.slice().reverse().map((record) => h("div", { key: record.id, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
                  h("div", { className: "scu-actions", style: { marginTop: 0 } },
                    h("strong", null, record.title || "手动记忆"),
                    h("button", { type: "button", className: "scu-btn", onClick: () => void removeMemory(record.id) }, "删除")),
                  h("div", { style: { whiteSpace: "pre-wrap", marginTop: "4px" } }, record.text)))
              : h("div", { className: "scu-hint" }, "暂无手动记忆")),
          );
      }

      function charactersView() {
        const current = characterData?.current;
        const list = characterData?.characters ?? [];
        const snapshots = characterData?.snapshots ?? [];
        const layers = personaData?.layers ?? {};
        const layerTabs = [["full", "整卡"], ["core", "核心"], ["tone", "语气"], ["daily", "日常"]];
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "人格卡版本"),
            personaPresetPicker(),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(personaPresetBusy), onClick: () => void saveCurrentPersonaPreset() }, "另存当前为新预设"),
              (() => {
                const active = (personaData?.presets ?? []).find((p) => p.id === personaData?.activePresetId);
                return active && !active.readonly
                  ? h("button", { type: "button", className: "scu-btn", disabled: Boolean(personaPresetBusy), onClick: () => void deletePersonaPreset(active.id) }, "删除当前预设")
                  : null;
              })()),
            h("div", { className: "scu-hint" }, "切换会先备份当前人格卡；原始预设只读不可删除。")),
          h("div", { className: "scu-card" },
            h("h4", null, "当前角色"),
            h("div", { className: "scu-hint" }, current ? `${current.name}（epoch ${current.epoch}）` : "尚未加载角色"),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn", onClick: () => void characterAction("snapshot", { reason: "manual" }) }, "立即存档"))),
          h("div", { className: "scu-card" },
            h("h4", null, "导出人格与记忆"),
            h("div", { className: "scu-actions", style: { marginTop: 0 } },
              h("input", { type: "text", className: "scu-input", style: { minWidth: "260px" }, placeholder: "导出目录（留空 = 数据目录\\backups；可填绝对路径如 D:\\备份）", value: exportDir, onChange: (e) => setExportDir(e.target.value) }),
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(exportBusy), onClick: () => void runExport("bundle") }, exportBusy === "bundle" ? "打包中…" : "导出角色包（tar.gz）"),
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(exportBusy), onClick: () => void runExport("text") }, exportBusy === "text" ? "生成中…" : "导出文字版（.md）")),
            exportNotice ? h("div", { className: "scu-hint" }, exportNotice) : h("div", { className: "scu-hint" }, "角色包 = 整个 characters/<id>/（人格+记忆+状态+对齐），可原样恢复；文字版 = 人格+记忆的 Markdown，人可读。")),
          h("div", { className: "scu-card" },
            h("h4", null, "载入角色包"),
            h("div", { className: "scu-actions", style: { marginTop: 0 } },
              h("input", { type: "text", className: "scu-input", style: { minWidth: "260px" }, placeholder: "角色包路径（.tar.gz，可填绝对路径或相对数据目录）", value: importFile, onChange: (e) => setImportFile(e.target.value) }),
              h("button", { type: "button", className: "scu-btn", disabled: importBusy, onClick: () => void runImport() }, importBusy ? "载入中…" : "载入角色包")),
            importNotice ? h("div", { className: "scu-hint" }, importNotice) : h("div", { className: "scu-hint" }, "载入会先备份同名角色目录（backups/char-import-backup-*）再覆盖；不会自动切到新角色（要切的话在“全部角色”里加载）。")),
          h("div", { className: "scu-card" },
            h("h4", null, "导入数据整包"),
            h("div", { className: "scu-actions", style: { marginTop: 0 } },
              h("input", { type: "text", className: "scu-input", style: { minWidth: "260px" }, placeholder: "数据整包路径（.zip / .tar.gz，可填绝对路径或相对数据目录）", value: dataPackFile, onChange: (e) => setDataPackFile(e.target.value) }),
              h("input", { type: "password", className: "scu-input", style: { maxWidth: "200px" }, placeholder: "数据整包密码（加密包必填）", value: dataPackPassword, onChange: (e) => setDataPackPassword(e.target.value) }),
              h("button", { type: "button", className: "scu-btn", disabled: dataPackBusy, onClick: () => void runDataPackImport() }, dataPackBusy ? "导入中…" : "导入数据整包")),
            dataPackNotice ? h("div", { className: "scu-hint" }, dataPackNotice) : h("div", { className: "scu-hint" }, "导入整份数据（角色/记忆/配置等）：先备份现有数据，凭据不覆盖；当前角色切到包里的角色，原有角色（如默认模板）保留。加密包需填密码。")),
          h("div", { className: "scu-card" },
            h("h4", null, `角色存档（${snapshots.length}）`),
            snapshots.length ? snapshots.map((s) => h("div", { key: s.slot, style: { padding: "6px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("div", { className: "scu-actions", style: { marginTop: 0 } },
                h("strong", null, s.slot),
                h("button", { type: "button", className: "scu-btn", onClick: () => void characterAction("restore", { slot: s.slot }) }, "回档")),
              h("div", { className: "scu-hint" }, `${s.reason || ""} · ${s.createdAt || ""}`)))
              : h("div", { className: "scu-hint" }, "暂无存档")),
          h("div", { className: "scu-card" },
            h("h4", null, `全部角色（${list.length}）`),
            list.length ? list.map((item) => h("div", { key: item.id, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("div", { className: "scu-actions", style: { marginTop: 0 } },
                h("strong", null, item.name),
                item.current ? h("span", { className: "scu-pill ok" }, "当前") : h("button", { type: "button", className: "scu-btn", onClick: () => void switchCharacter(item.id) }, "加载"),
                !item.current ? h("button", { type: "button", className: "scu-btn", onClick: () => { if (window.confirm(`删除角色 ${item.name}？`)) void characterAction("delete", { id: item.id }); } }, "删除") : null),
              h("div", { className: "scu-hint" }, `人格 ${item.personaChars ?? 0} 字 · 更新 ${item.updatedAt || "—"}`)))
              : h("div", { className: "scu-hint" }, "还没有角色"),
            h("div", { className: "scu-actions" },
              h("input", { className: "scu-input", placeholder: "新角色名", value: newCharacterName, onChange: (e) => setNewCharacterName(e.target.value), style: { maxWidth: "220px" } }),
              h("button", { type: "button", className: "scu-btn", onClick: () => void createCharacter() }, "新建并加载")),
            h("textarea", { className: "scu-input", rows: 3, placeholder: "新角色人格卡（可空）", value: newCharacterPersona, onChange: (e) => setNewCharacterPersona(e.target.value), style: { marginTop: "8px" } }),
            characterNotice ? h("div", { className: "scu-hint" }, characterNotice) : null),
          h("div", { className: "scu-card" },
            h("h4", null, "人格卡编辑"),
            h("div", { className: "scu-actions" },
              ...layerTabs.map(([id, label]) => h("button", { key: id, type: "button", className: "scu-btn" + (personaLayer === id ? " primary" : ""), onClick: () => selectPersonaLayer(id) }, label)),
              h("button", { type: "button", className: "scu-btn" + (personaLayer === "scene" ? " primary" : ""), onClick: () => selectPersonaLayer("scene", personaScene) }, "场景")),
            personaLayer === "scene" ? h("div", { className: "scu-actions" },
              ...["qq-group", "qq-private", "bili", "pet"].map((id) => h("button", { key: id, type: "button", className: "scu-btn" + (personaScene === id ? " primary" : ""), onClick: () => selectPersonaLayer("scene", id) }, personaData?.sceneLabels?.[id] || id))) : null,
            h("div", { className: "scu-hint" }, `当前层：${personaLayer}${personaLayer === "scene" ? " / " + personaScene : ""} · ${personaText.length} 字`),
            h("textarea", { className: "scu-input", rows: 14, value: personaText, onChange: (e) => setPersonaText(e.target.value), style: { marginTop: "8px" } }),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", onClick: () => void savePersona() }, "保存人格层"))),
        );
      }

      function watchView() {
        const q = watchQuery.trim().toLowerCase();
        const list = q ? watchEntries.filter((e) => `${e.title || ""} ${e.up || ""} ${e.bvid || ""}`.toLowerCase().includes(q)) : watchEntries;
        const today = new Date().toISOString().slice(0, 10);
        const todayCount = watchEntries.filter((e) => String(e.at || "").slice(0, 10) === today).length;
        const unique = new Set(watchEntries.map((e) => e.bvid).filter(Boolean)).size;
        const deep = watchEntries.filter((e) => e.frames === true || e.source === "debrief" || e.mode === "deep").length;
        const fmtDuration = (s) => { const n = Number(s) || 0; return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "观看历史"),
            h("div", { className: "scu-hint" }, `共 ${watchEntries.length} 条 · 今天 ${todayCount} · 深看/抽帧 ${deep} · 不同视频 ${unique}`),
            h("div", { className: "scu-actions" },
              h("input", { className: "scu-input", placeholder: "搜标题 / UP / BV", value: watchQuery, onChange: (e) => setWatchQuery(e.target.value), style: { maxWidth: "300px" } }),
              h("button", { type: "button", className: "scu-btn", onClick: () => void loadWatch() }, "刷新"))),
          h("div", { className: "scu-card" },
            list.length ? list.map((e) => h("div", { key: `${e.at}-${e.bvid}`, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("div", { style: { fontWeight: 600 } }, e.title || e.bvid || "未命名视频"),
              h("div", { className: "scu-hint" }, `${String(e.at || "").replace("T", " ").slice(0, 16)} · ${e.up || "—"} · ${fmtDuration(e.duration)} · ${e.mode || e.source || "—"} · 评分 ${e.score ?? "—"} · ${e.bvid || ""}`)))
              : h("div", { className: "scu-hint" }, "还没有观看记录。")));
      }

      function knowledgeView(m) {
        const connected = Boolean(knowledgeFeedback?.connected);
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "梗百科反馈", h("span", { className: "scu-pill " + (connected ? "ok" : "") }, connected ? "已连接" : "未连接")),
            h("div", { className: "scu-hint" }, connected
              ? `凭证有效期至 ${knowledgeFeedback.expiresAt || "未知"}；可在词条反馈工具中使用。`
              : "先在下方配置联系方式并保存，再点连接领取反馈凭证。联系方式只用于领取凭证。"),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", onClick: () => void claimKnowledgeFeedback() }, connected ? "更新凭据" : "连接梗维基"),
              knowledgeNotice ? h("span", { className: "scu-hint" }, knowledgeNotice) : null)),
          );
      }

      function diagnosticsView() {
        const checks = Object.values(moduleChecks);
        const passed = checks.filter((x) => x.ok).length;
        const evalSummary = evalReport?.summary;
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "行为评测报告"),
            h("div", { className: "scu-hint" }, "显示最近一次本地评测结果；点“运行行为评测”生成/更新报告（只跑测试，不影响插件运行）。"),
            evalReport?.exists
              ? h("div", { className: "scu-hint", style: { marginTop: "8px" } },
                  `最近一次：${evalSummary ? `${evalSummary.passed}/${evalSummary.total} 通过` : "已生成"}${evalSummary?.at ? ` · ${evalSummary.at}` : ""}${evalSummary?.elapsedMs ? ` · ${evalSummary.elapsedMs}ms` : ""}`)
              : h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "暂无评测报告（在项目目录运行 npm run eval 生成）"),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", disabled: Boolean(evalReportBusy), onClick: () => void runEvalReport() }, evalReportBusy ? "评测中…" : "运行行为评测"),
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(evalReportBusy), onClick: () => void loadEvalReport() }, evalReportBusy ? "读取中…" : "刷新报告")),
            evalRunNotice ? h("div", { className: "scu-hint" }, evalRunNotice) : null,
            evalReport?.exists ? h("details", { className: "scu-hint", style: { marginTop: "8px" } },
              h("summary", null, "查看报告全文"),
              h("pre", { className: "scu-code", style: { margin: "8px 0 0", whiteSpace: "pre-wrap", maxHeight: "360px", overflow: "auto" } }, String(evalReport.markdown || ""))) : null),
          h("div", { className: "scu-card" },
            h("h4", null, "体检"),
            h("div", { className: "scu-hint" }, checks.length ? `最近检查：通过 ${passed} / ${checks.length}` : "还没有检查结果"),
            h("div", { className: "scu-actions" },
              h("button", { type: "button", className: "scu-btn primary", disabled: actionBusy === "all:check", onClick: () => void runCheckAll() }, actionBusy === "all:check" ? "检查中…" : "重新体检"),
              h("button", { type: "button", className: "scu-btn", onClick: () => void testNotify() }, "测试通知"),
              h("a", { className: "scu-btn", href: `${API}/vendor`, target: "_blank", rel: "noreferrer" }, "查看 vendor 清单"),
              notifyTestNotice ? h("span", { className: "scu-hint" }, notifyTestNotice) : null,
              h("span", { className: "scu-hint" }, `数据目录：${data?.dataDir || "—"}`))),
          h("div", { className: "scu-card" },
            h("h4", null, "模块状态"),
            h("div", { className: "scu-grid" }, moduleCards.map((m) => h("div", { key: m.id, className: "scu-stat" },
              h("div", { style: { fontWeight: 600 } }, m.title),
              h("div", { className: "scu-hint" }, m.state || "—"),
              h("div", { className: "scu-hint" }, m.status?.detail || m.description || ""),
              moduleChecks[m.id] ? h("details", { className: "scu-hint" },
                h("summary", null, moduleChecks[m.id].ok ? "检查通过" : "需关注"),
                h("ul", { className: "scu-legacy-list" }, (moduleChecks[m.id].checks ?? []).map((c, i) => h("li", { key: i }, `${c.ok ? "✓" : "✗"} ${c.name}：${c.detail}`)))) : null)))),
          h("div", { className: "scu-card" },
            h("h4", null, "最近日志"),
            h("div", { className: "scu-actions" }, h("button", { type: "button", className: "scu-btn", onClick: () => void loadDiagnosticsLogs() }, "刷新日志")),
            h("div", { className: "scu-hint" },
              diagLogMeta.log?.file
                ? `日志文件：${diagLogMeta.log.file}（${Math.round((diagLogMeta.log.size || 0) / 1024)} KB，${diagLogMeta.log.maxFiles || 5} 份 × ${Math.round((diagLogMeta.log.maxFileBytes || 0) / 1024 / 1024)} MB 轮转）`
                : "日志文件：未配置（仅内存 500 行）"),
            diagLogMeta.recentErrors?.length
              ? h("details", { className: "scu-hint", style: { marginTop: "8px" }, open: true },
                  h("summary", null, `最近错误（${diagLogMeta.recentErrors.length}）`),
                  h("pre", { className: "scu-code", style: { margin: "8px 0 0", whiteSpace: "pre-wrap", maxHeight: "180px", overflow: "auto" } }, diagLogMeta.recentErrors.join("\n")))
              : h("div", { className: "scu-hint" }, "最近错误：无"),
            diagLogs.length ? h("pre", { className: "scu-code", style: { margin: 0, whiteSpace: "pre-wrap", maxHeight: "260px", overflow: "auto" } }, diagLogs.join("\n")) : h("div", { className: "scu-hint" }, "暂无日志")));
      }

      function stopPreviewAudio() {
        previewAudioSeqRef.current += 1;
        const cur = previewAudioRef.current;
        previewAudioRef.current = null;
        if (cur) {
          try { cur.source.onended = null; cur.source.stop(); } catch {}
          try { cur.source.disconnect(); } catch {}
          try { cur.gain.disconnect(); } catch {}
          try { cur.limiter.disconnect(); } catch {}
          try { cur.ctx.close(); } catch {}
        }
        return previewAudioSeqRef.current;
      }

      function applyPreviewGain(kind, db) {
        const cur = previewAudioRef.current;
        if (!cur || cur.kind !== kind) return;
        const v = normalizeClientDb(db);
        try {
          const now = cur.ctx.currentTime;
          cur.gain.gain.setTargetAtTime(dbToGain(v), now, 0.01);
          cur.limiter.threshold.setTargetAtTime(v > 0 ? -1 : 0, now, 0.01);
        } catch {}
      }

      async function playPreviewAudio(base64, seq, kind, getDb) {
        if (seq !== previewAudioSeqRef.current) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) throw new Error("浏览器不支持 Web Audio");
        const ctx = new AC();
        let source = null;
        let gain = null;
        let limiter = null;
        try {
          const bin = atob(String(base64));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const buffer = await ctx.decodeAudioData(bytes.buffer);
          if (seq !== previewAudioSeqRef.current) { try { await ctx.close(); } catch {} return; }
          source = ctx.createBufferSource();
          source.buffer = buffer;
          gain = ctx.createGain();
          gain.gain.value = dbToGain(getDb());
          limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = normalizeClientDb(getDb()) > 0 ? -1 : 0;
          limiter.knee.value = 0;
          limiter.ratio.value = 20;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.05;
          source.connect(gain);
          gain.connect(limiter);
          limiter.connect(ctx.destination);
          const entry = { ctx, source, gain, limiter, kind };
          previewAudioRef.current = entry;
          source.onended = () => {
            if (previewAudioRef.current !== entry) return;
            previewAudioRef.current = null;
            try { source.disconnect(); gain.disconnect(); limiter.disconnect(); ctx.close(); } catch {}
          };
          if (ctx.state === "suspended") { try { await ctx.resume(); } catch {} }
          if (seq !== previewAudioSeqRef.current) { stopPreviewAudio(); return; }
          source.start(0);
        } catch (err) {
          try { source?.disconnect(); } catch {}
          try { gain?.disconnect(); } catch {}
          try { limiter?.disconnect(); } catch {}
          try { await ctx.close(); } catch {}
          if (previewAudioRef.current?.ctx === ctx) previewAudioRef.current = null;
          throw err;
        }
      }

      function setVolumeLocal(kind, db) {
        const v = normalizeClientDb(db);
        if (kind === "sing") { singVolumeDbRef.current = v; setSingVolumeDb(v); }
        else { voiceVolumeDbRef.current = v; setVoiceVolumeDb(v); }
        applyPreviewGain(kind, v);
        return v;
      }

      function clearSaveTimer(kind) {
        const ref = kind === "sing" ? singSaveTimerRef : voiceSaveTimerRef;
        if (ref.current) { clearTimeout(ref.current); ref.current = null; }
      }

      async function persistVolume(kind, db) {
        const seqRef = kind === "sing" ? singSaveSeqRef : voiceSaveSeqRef;
        const seq = (seqRef.current += 1);
        const endpoint = kind === "sing" ? `${API}/sing/volume` : `${API}/voice/volume`;
        try {
          const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ volumeDb: db }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          if (seq !== seqRef.current) return;
          const saved = normalizeClientDb(body.volumeDb ?? db);
          if (kind === "sing") {
            singVolumeDbRef.current = saved; setSingVolumeDb(saved);
            setSingVolumeNotice(`已保存：${formatDb(saved)}（发送 / 试听共用）`);
          } else {
            voiceVolumeDbRef.current = saved; setVoiceVolumeDb(saved);
            setVoiceVolumeNotice(`已保存：${formatDb(saved)}（QQ / 试听 / 桌宠共用）`);
          }
        } catch (e) {
          if (seq !== seqRef.current) return;
          const msg = `保存失败：${String(e?.message || e)}`;
          if (kind === "sing") setSingVolumeNotice(msg); else setVoiceVolumeNotice(msg);
        }
      }

      function onVolumeInput(kind, raw) {
        clearSaveTimer(kind);
        if (kind === "sing") singSaveSeqRef.current += 1; else voiceSaveSeqRef.current += 1;
        setVolumeLocal(kind, raw);
        if (kind === "sing") setSingVolumeNotice(""); else setVoiceVolumeNotice("");
      }

      function commitVolume(kind) {
        clearSaveTimer(kind);
        const ref = kind === "sing" ? singSaveTimerRef : voiceSaveTimerRef;
        ref.current = setTimeout(() => {
          ref.current = null;
          const latest = kind === "sing" ? singVolumeDbRef.current : voiceVolumeDbRef.current;
          void persistVolume(kind, latest);
        }, 300);
      }

      function resetVolume(kind) {
        clearSaveTimer(kind);
        setVolumeLocal(kind, 0);
        void persistVolume(kind, 0);
      }

      async function previewVoice() {
        const seq = stopPreviewAudio();
        setVoicePreviewBusy(true);
        setVoicePreviewNotice("正在合成试听…");
        try {
          const voice = String(draft["voice.defaultVoice"] ?? getPath(data?.config, "voice.defaultVoice") ?? "").trim();
          const res = await fetch(`${API}/voice/preview`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ voice }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          if (seq !== previewAudioSeqRef.current) return;
          if (body.audio) {
            try { await playPreviewAudio(body.audio, seq, "voice", () => voiceVolumeDbRef.current); }
            catch (e) { setVoicePreviewNotice("试听播放失败：" + String(e?.message || e)); return; }
          }
          setVoicePreviewNotice(`试听已生成：${localVoiceLabel(body.voice || voice || voiceDefault, "默认音色")} · ${body.bytes ?? 0} 字节`);
        } catch (e) { setVoicePreviewNotice("试听失败：" + String(e?.message || e)); }
        finally { setVoicePreviewBusy(false); }
      }

      async function setSingVoice(id) {
        setSingVoiceNotice("切换中…");
        try {
          const res = await fetch(`${API}/sing/voice`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ voice: id }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setSingVoiceList(body.voices ?? []); setSingVoiceCurrent(body.current ?? id);
          setSingVoiceNotice(`已切换唱歌音色：${(body.voices ?? []).find((v) => v.id === (body.current ?? id))?.label ?? id}`);
        } catch (e) { setSingVoiceNotice("切换失败：" + String(e?.message || e)); }
      }

      async function previewSingVoice() {
        const seq = stopPreviewAudio();
        setSingPreviewBusy(true); setSingPreviewNotice("正在加载试听…");
        try {
          const voice = singVoiceCurrent || String(singVoiceList.find((v) => v.available !== false)?.id || "");
          const res = await fetch(`${API}/sing/preview`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ voice }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          if (seq !== previewAudioSeqRef.current) return;
          if (body.audio) {
            try { await playPreviewAudio(body.audio, seq, "sing", () => singVolumeDbRef.current); }
            catch (e) { setSingPreviewNotice("试听播放失败：" + String(e?.message || e)); return; }
          }
          setSingPreviewNotice(`试听：${body.voiceLabel || body.voice} · Let Me Go · ${body.bytes ?? 0} 字节`);
        } catch (e) { setSingPreviewNotice("试听失败：" + String(e?.message || e)); }
        finally { setSingPreviewBusy(false); }
      }

      function speakerIcon() {
        return h("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
          h("path", { d: "M11 5 6 9H3v6h3l5 4V5Z" }),
          h("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }),
          h("path", { d: "M18.5 5.5a9 9 0 0 1 0 13" }));
      }

      function volumeControl(kind, value, notice) {
        const db = normalizeClientDb(value);
        const title = kind === "sing" ? "唱歌音量" : "说话语音音量";
        const sub = kind === "sing" ? "发送 / 试听共用" : "QQ / 试听 / 桌宠共用";
        return h("div", { className: "scu-volume" },
          h("div", { className: "scu-volume-head" },
            h("span", { className: "scu-volume-title" }, title, h("span", { className: "scu-volume-sub" }, sub)),
            notice ? h("span", { className: "scu-hint" }, notice) : null),
          h("div", { className: "scu-volume-row" },
            h("span", { className: "scu-volume-icon" }, speakerIcon()),
            h("input", {
              type: "range", className: "scu-volume-range", min: VOLUME_MIN_DB, max: VOLUME_MAX_DB, step: VOLUME_STEP_DB,
              value: String(db), "aria-label": title, title: `${title}（${sub}）`,
              onChange: (e) => onVolumeInput(kind, Number(e.target.value)),
              onPointerUp: () => commitVolume(kind),
              onMouseUp: () => commitVolume(kind),
              onTouchEnd: () => commitVolume(kind),
              onKeyUp: () => commitVolume(kind),
              onBlur: () => commitVolume(kind),
            }),
            h("span", { className: `scu-volume-val${db === 0 ? " zero" : ""}` }, formatDb(db)),
            db !== 0 ? h("button", { type: "button", className: "scu-volume-reset", onClick: () => resetVolume(kind) }, "归零") : null));
      }

      function voiceView() {
        const current = String(draft["voice.defaultVoice"] ?? getPath(data?.config, "voice.defaultVoice") ?? "");
        const packs = voicePacksData?.packs ?? [];
        const packAction = async (action, id) => {
          setVoicePackBusy(`${action}:${id}`);
          setVoicePackNotice(`${action} ${id} 中…`);
          try {
            const res = await fetch(`${API}/voice/packs`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ action, id, force: action === "install" && packs.find((p) => p.id === id)?.installed === true }) });
            const body = await res.json().catch(() => ({}));
            if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
            setVoicePackNotice(`${action} ${id} 已提交`);
            await loadVoicePacks();
          } catch (e) { setVoicePackNotice(`${action} ${id} 失败：${String(e?.message || e)}`); }
          finally { setVoicePackBusy(""); }
        };
        return h("div", null,
          h("div", { className: "scu-card" },
          h("h4", null, "唱歌语音包 · 音色选择与试听"),
          h("div", { className: "scu-hint" }, singVoiceList.length ? `唱歌语音包提供 ${singVoiceList.length} 个可选音色（RVC 翻唱模型）。` : "还没有读取到唱歌音色列表，点击刷新音色。"),
          h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "默认唱歌音色",
            h("select", { className: "scu-input", value: singVoiceCurrent, onChange: (e) => void setSingVoice(e.target.value) },
              singVoiceList.map((v) => h("option", { key: v.id, value: v.id, disabled: v.available === false, title: v.desc || "" }, `${v.label}${v.available === false ? "（未就绪）" : ""}`)))),
          h("div", { className: "scu-actions" },
            h("button", { type: "button", className: "scu-btn", onClick: () => void loadSingVoices() }, "刷新音色"),
            h("button", { type: "button", className: "scu-btn", disabled: singPreviewBusy, onClick: () => void previewSingVoice() }, singPreviewBusy ? "加载中…" : "试听当前音色（Let Me Go）"),
            singVoiceNotice ? h("span", { className: "scu-hint" }, singVoiceNotice) : null,
            singPreviewNotice ? h("span", { className: "scu-hint" }, singPreviewNotice) : null),
          volumeControl("sing", singVolumeDb, singVolumeNotice)),
          h("div", { className: "scu-card" },
          h("h4", null, "本地语音 · 音色选择与试听"),
          h("div", { className: "scu-hint" }, voiceList.length ? `本地语音包提供 ${voiceList.length} 个可选音色。` : "还没有读取到音色列表，点击刷新音色。"),
          h("label", { className: "scu-hint", style: { display: "block", marginTop: "8px" } }, "默认音色",
            h("select", { className: "scu-input", value: current, onChange: (e) => setDraft((prev) => ({ ...prev, "voice.defaultVoice": e.target.value })) },
              h("option", { value: "" }, `跟随语音包默认${voiceDefault ? `（${localVoiceLabel(voiceDefault)}）` : ""}`),
              orderedVoices(voiceList).map((v) => h("option", { key: v.id, value: v.id, title: v.desc || "" }, localVoiceLabel(v.id, v.desc))))),
          h("div", { className: "scu-actions" },
            h("button", { type: "button", className: "scu-btn", onClick: () => void loadVoices() }, "刷新音色"),
            h("button", { type: "button", className: "scu-btn", disabled: voicePreviewBusy, onClick: () => void previewVoice() }, voicePreviewBusy ? "合成中…" : "试听当前音色"),
            voicePreviewNotice ? h("span", { className: "scu-hint" }, voicePreviewNotice) : null),
          volumeControl("voice", voiceVolumeDb, voiceVolumeNotice)),
          h("div", { className: "scu-card" },
            h("h4", null, "语音包安装与更新"),
            h("div", { className: "scu-hint" }, voicePacksData ? `语音包目录：${voicePacksData.packsDir}` : "正在读取语音包状态…"),
            packs.map((p) => h("div", { key: p.id, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("div", { className: "scu-actions", style: { marginTop: 0 } },
                h("strong", null, p.title || p.id),
                h("span", { className: "scu-pill " + (p.running ? "ok" : "") }, p.running ? "运行中" : p.installed ? "已安装" : "未安装")),
              h("div", { className: "scu-hint" }, `版本 ${p.version || "—"} · ${p.installed ? "已安装" : "未安装"}`),
              h("div", { className: "scu-actions" },
                h("button", { type: "button", className: "scu-btn", disabled: Boolean(voicePackBusy), onClick: () => void packAction("install", p.id) }, p.installed ? "更新/重装" : "安装"),
                p.running
                  ? h("button", { type: "button", className: "scu-btn", disabled: Boolean(voicePackBusy), onClick: () => void packAction("stop", p.id) }, "停止")
                  : h("button", { type: "button", className: "scu-btn", disabled: Boolean(voicePackBusy), onClick: () => void packAction("start", p.id) }, "启动"),
                h("button", { type: "button", className: "scu-btn", disabled: Boolean(voicePackBusy), onClick: () => void loadVoicePacks() }, "刷新")))),
            voicePackNotice ? h("div", { className: "scu-hint" }, voicePackNotice) : null));
      }

      function tokenView() {
        const val = (p) => (draft[p] !== undefined ? draft[p] : getPath(data?.config, p));
        const num = (p) => { const v = val(p); return v === null || v === undefined || v === "" ? null : Number(v); };
        const set = (patch) => setDraft((prev) => ({ ...prev, ...patch }));
        const sumCny = ["budget.qqCny", "budget.biliCny", "budget.otherCny"].map(num).filter((v) => v !== null && Number.isFinite(v)).reduce((a, b) => a + b, 0);
        const scopeKeys = ["budget.qqCny", "budget.biliCny", "budget.otherCny", "budget.qqTokens", "budget.biliTokens", "budget.otherTokens"];
        const budget = data?.budget ?? {};
        const scopes = [["total", "总额"], ["qq", "QQ"], ["bili", "B站"], ["other", "其他"]];
        return h("div", { className: "scu-card" },
          h("h4", null, "额度快捷操作"),
          h("div", { className: "scu-actions" },
            h("button", { type: "button", className: "scu-btn", onClick: () => set({ "budget.totalCny": 8 }) }, "设为 ¥8"),
            h("button", { type: "button", className: "scu-btn", onClick: () => set({ "budget.totalTokens": 8000000 }) }, "设为 8M"),
            h("button", { type: "button", className: "scu-btn", onClick: () => set({ "budget.totalCny": sumCny }) }, "= QQ+B站+其他 之和"),
            h("button", { type: "button", className: "scu-btn", onClick: () => set(Object.fromEntries(scopeKeys.map((k) => [k, ""]))) }, "只留总额度"),
            h("button", { type: "button", className: "scu-btn", onClick: () => set({ "budget.totalCny": "", "budget.totalTokens": "" }) }, "清空总额")),
          budget.enabled === false ? h("div", { className: "scu-hint", style: { marginTop: "8px" } }, "花费统计与预算限制已关闭（可在下方“额度”设置里重新开启）。") : null,
          h("h4", null, "今日用量"),
          h("div", { className: "scu-grid" }, scopes.map(([id, label]) => {
            const r = budget.ratios?.[id]; const tr = budget.tokenRatios?.[id];
            const pct = Math.max(r == null ? 0 : Math.min(100, Math.round(r * 100)), tr == null ? 0 : Math.min(100, Math.round(tr * 100)));
            return h("div", { key: id, className: "scu-stat" },
              h("div", { className: "scu-hint" }, label),
              h("div", { className: "n" }, `¥${Number(budget.usage?.[id]?.cost || 0).toFixed(4)}`),
              h("div", { className: "scu-hint" }, `${Number(budget.usage?.[id]?.tokens || 0).toLocaleString()} token · 额度 ${pct}%`),
              h("div", { style: { height: "6px", background: "var(--dsw-alias-border-l1)", borderRadius: "3px", marginTop: "4px" } },
                h("div", { style: { width: `${pct}%`, height: "6px", background: pct >= 100 ? "var(--dsw-alias-error)" : "var(--dsw-alias-brand)", borderRadius: "3px" } })));
          })));
      }

      async function alignAction(action, extra = {}) {
        try {
          const res = await fetch(`${API}/align`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ action, ...extra }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setAlignNotice(action === "add" ? "已添加对齐" : action === "scan" ? "扫描完成" : action === "confirmCandidate" ? "已确认候选" : action === "rejectCandidate" ? "已拒绝候选" : "已删除对齐");
          if (action === "add") { setAlignLabel(""); setAlignQq(""); setAlignBili(""); setAlignNote(""); }
          await loadAlign();
        } catch (e) { setAlignNotice("失败：" + String(e?.message || e)); }
      }

      function alignView() {
        const links = alignData?.links ?? [];
        const candidates = alignData?.candidates ?? [];
        return h("div", { className: "scu-card" },
          h("h4", null, `已对齐身份（${links.length}）`),
          links.length ? links.map((l) => h("div", { key: l.id, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
            h("div", { className: "scu-actions", style: { marginTop: 0 } },
              h("strong", null, l.label || "未命名"),
              h("button", { type: "button", className: "scu-btn", onClick: () => void alignAction("delete", { id: l.id }) }, "删除")),
            h("div", { className: "scu-hint" }, `QQ ${l.qq || "—"} ${l.qqName || ""} · B站 ${l.bili || "—"} ${l.biliName || ""}${l.note ? ` · ${l.note}` : ""}`))) : h("div", { className: "scu-hint" }, "还没有对齐记录"),
          h("h4", { style: { marginTop: "12px" } }, `候选（${candidates.length}）`),
          h("div", { className: "scu-actions" }, h("button", { type: "button", className: "scu-btn", onClick: () => void alignAction("scan") }, "扫描最近 QQ 消息")),
          candidates.length ? candidates.map((c) => h("div", { key: c.id, style: { padding: "6px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
            h("div", { className: "scu-actions", style: { marginTop: 0 } },
              h("strong", null, c.qqName || c.qq),
              h("span", { className: "scu-hint" }, `QQ ${c.qq} ↔ B站 mid ${c.bili}`),
              h("button", { type: "button", className: "scu-btn", onClick: () => void alignAction("confirmCandidate", { id: c.id }) }, "确认"),
              h("button", { type: "button", className: "scu-btn", onClick: () => void alignAction("rejectCandidate", { id: c.id }) }, "拒绝")),
            h("div", { className: "scu-hint" }, `${c.evidence || ""}`))) : h("div", { className: "scu-hint" }, "暂无候选"),
          h("div", { className: "scu-actions", style: { marginTop: "8px" } },
            h("input", { className: "scu-input", placeholder: "称呼", value: alignLabel, onChange: (e) => setAlignLabel(e.target.value) }),
            h("input", { className: "scu-input", placeholder: "QQ 号", value: alignQq, onChange: (e) => setAlignQq(e.target.value) }),
            h("input", { className: "scu-input", placeholder: "B站 mid", value: alignBili, onChange: (e) => setAlignBili(e.target.value) }),
            h("input", { className: "scu-input", placeholder: "备注（可选）", value: alignNote, onChange: (e) => setAlignNote(e.target.value) }),
            h("button", { type: "button", className: "scu-btn primary", onClick: () => void alignAction("add", { link: { label: alignLabel, qq: alignQq, bili: alignBili, note: alignNote } }) }, "添加对齐")),
          alignNotice ? h("div", { className: "scu-hint" }, alignNotice) : null);
      }

      async function startBiliQr(target) {
        setBiliQr({ phase: "starting", target });
        try {
          const res = await fetch(`${API}/bili/qr/start`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ target }) });
          const r = await res.json().catch(() => ({}));
          if (!res.ok || !r.ok) throw new Error(r.error || `HTTP ${res.status}`);
          setBiliQr({ phase: "waiting", target, id: r.id, image: r.image, expected: r.expected || {} });
        } catch (e) { setBiliQr({ phase: "error", target, error: String(e?.message || e) }); }
      }

      async function verifyBiliAccount(target) {
        setBiliAccountNotice(`${target === "fish" ? "小肥鱼" : "主人"} 核查中…`);
        try {
          const res = await fetch(`${API}/bili/account/verify`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ target }) });
          const r = await res.json().catch(() => ({}));
          if (r.ok) setBiliAccountNotice(`${target === "fish" ? "小肥鱼" : "主人"} 登录有效：${r.account?.name || ""}（${r.account?.mid || ""}）`);
          else setBiliAccountNotice(`${target === "fish" ? "小肥鱼" : "主人"} 登录失效：${r.error || "未知错误"}`);
          await loadBiliAccounts();
        } catch (e) { setBiliAccountNotice("核查失败：" + String(e?.message || e)); }
      }

      async function closeBiliQr() {
        if (biliQr?.id) {
          try { await fetch(`${API}/bili/qr/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: biliQr.id }) }); } catch {}
        }
        setBiliQr(null);
      }

      function modelView() {
        const targets = modelSync?.targets ?? [];
        const ms = modelSync?.modelSync ?? {};
        const models = modelSync?.models ?? {};
        const runSync = async (action) => {
          setModelSyncBusy(action);
          setModelSyncNotice("");
          try {
            const picked = targets.filter((t) => modelSyncPickedRef.current[t.id] === true).map((t) => t.id);
            const res = await fetch(`${API}/model-sync`, {
              method: "POST",
              headers: { "content-type": "application/json", accept: "application/json" },
              body: JSON.stringify({ action, provider: modelSyncProvider.trim(), model: modelSyncModel.trim(), targets: picked }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
            const applied = body.apply?.applied?.length ?? 0;
            const failed = body.apply?.failed?.length ?? 0;
            setModelSyncNotice(`${action === "all" ? "已全部同步" : "已部分同步"}：已应用到 ${applied} 个会话${failed ? `，${failed} 个失败` : ""}。`);
            await loadModelSync();
            // DSH 的会话模型投影可能稍后才刷新：同步完成后补刷一次，不做后台轮询。
            setTimeout(() => { void loadModelSync(); }, 800);
          } catch (e) { setModelSyncNotice(`同步失败：${String(e?.message || e)}`); }
          finally { setModelSyncBusy(""); }
        };
        const providers = modelCatalog.providers ?? [];
        const modelsFor = (pid) => modelCatalog.models?.[pid] ?? [];
        const providerOptions = providers.slice();
        if (modelSyncProvider && !providerOptions.some((p) => p.id === modelSyncProvider)) providerOptions.push({ id: modelSyncProvider, name: modelSyncProvider });
        const modelOptions = modelsFor(modelSyncProvider).slice();
        if (modelSyncModel && !modelOptions.some((m) => m.id === modelSyncModel)) modelOptions.push({ id: modelSyncModel, name: modelSyncModel });
        const onProviderChange = (value) => {
          setModelSyncProvider(value);
          const first = modelsFor(value)[0]?.id || "";
          setModelSyncModel(first);
        };
        return h("div", null,
          h("div", { className: "scu-card" },
            h("h4", null, "统一模型"),
            h("div", { className: "scu-hint" }, "同步后，所有被勾选的 SurfCore 会话统一使用这里的 provider / model。修改已保存的模型后，手动改过的会话不会自动矫正，只有再次点击同步才会覆盖。"),
            h("div", { className: "scu-fields", style: { marginTop: "8px" } },
              h("label", { className: "scu-field", key: "provider" }, h("div", { className: "scu-field-label" }, "provider"),
                h("select", { className: "scu-input", value: modelSyncProvider, onChange: (e) => onProviderChange(e.target.value) },
                  h("option", { value: "" }, providers.length ? "请选择 provider" : "正在读取 provider…"),
                  providerOptions.map((p) => h("option", { key: p.id, value: p.id }, p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id)))),
              h("label", { className: "scu-field", key: "model" }, h("div", { className: "scu-field-label" }, "model"),
                h("select", { className: "scu-input", value: modelSyncModel, onChange: (e) => setModelSyncModel(e.target.value), disabled: !modelSyncProvider },
                  h("option", { value: "" }, modelSyncProvider ? (modelOptions.length ? "请选择 model" : "该 provider 暂无模型") : "先选择 provider"),
                  modelOptions.map((m) => h("option", { key: m.id, value: m.id }, m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id))))),
            h("div", { className: "scu-hint" }, ms.mode === "all" ? "当前状态：全部同步" : ms.mode === "partial" ? `当前状态：部分同步（${targets.filter((t) => t.enabled).length} 项）` : "当前状态：尚未同步"),
            ms.lastSyncAt ? h("div", { className: "scu-hint" }, `上次同步：${new Date(ms.lastSyncAt).toLocaleString('zh-CN', { hour12: false })}`) : null),
          h("div", { className: "scu-card" },
            h("h4", null, "可同步调用项"),
            h("div", { className: "scu-hint" }, "勾选=这次要同步的项；点“部分同步”执行一次。每项右侧显示当前实际使用的模型。"),
            targets.length ? h("div", { style: { marginTop: "8px" } }, targets.map((t) => h("label", { key: t.id, style: { display: "flex", alignItems: "center", gap: "8px", padding: "6px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("input", {
                type: "checkbox",
                checked: modelSyncPicked[t.id] === true,
                onChange: (e) => {
                  const checked = e.target.checked;
                  const next = { ...modelSyncPickedRef.current, [t.id]: checked };
                  modelSyncPickedRef.current = next;
                  setModelSyncPicked(next);
                },
              }),
              h("span", { style: { flex: 1 } }, t.label, h("span", { className: "scu-hint", style: { display: "block", margin: 0 } }, t.hint || "")),
              h("div", { style: { textAlign: "right", maxWidth: "46%", flex: "0 0 auto" } },
                h("div", { className: "scu-code", title: String(models[t.id]?.text || ""), style: { margin: 0, overflowWrap: "anywhere" } }, String(models[t.id]?.text || "读取中…")))))) : h("div", { className: "scu-hint" }, "正在读取调用项…"),
            h("div", { className: "scu-actions", style: { marginTop: "12px" } },
              h("button", { type: "button", className: "scu-btn primary", disabled: Boolean(modelSyncBusy), onClick: () => void runSync("all") }, modelSyncBusy === "all" ? "同步中…" : "全部同步"),
              h("button", { type: "button", className: "scu-btn", disabled: Boolean(modelSyncBusy), onClick: () => void runSync("partial") }, modelSyncBusy === "partial" ? "同步中…" : "部分同步")),
            h("div", { className: "scu-hint", style: { marginTop: "6px" } }, `当前已勾选 ${targets.filter((t) => modelSyncPicked[t.id] === true).length} 项；点“部分同步”只执行一次，不会持续锁定模型。`),
            modelSyncNotice ? h("div", { className: "scu-hint" }, modelSyncNotice) : null));
      }

      function biliAccountView() {
        const roles = [["fish", "小肥鱼 B站账号"], ["owner", "主人 B站账号"]];
        const qr = biliQr;
        return h("div", { className: "scu-card" },
          h("h4", null, "B站 登录账号"),
          h("div", { className: "scu-hint" }, "扫码登录只保存 cookie；主人号只用于读取偏好，不会用主人号发评论/动态。"),
          roles.map(([id, label]) => {
            const a = biliAccounts?.[id] ?? {};
            return h("div", { key: id, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)" } },
              h("div", { className: "scu-actions", style: { marginTop: 0 } },
                h("strong", null, label),
                h("span", { className: "scu-pill " + (a.configured ? "ok" : "") }, a.configured ? "已配置" : "未登录")),
              h("div", { className: "scu-hint" }, a.configured ? `${a.name || "（无昵称）"} · mid ${a.mid || "—"} · 保存于 ${a.savedAt || "—"}` : "还没有凭据"),
              h("div", { className: "scu-actions" },
                h("button", { type: "button", className: "scu-btn primary", onClick: () => void startBiliQr(id) }, "扫码登录"),
                h("button", { type: "button", className: "scu-btn", onClick: () => void verifyBiliAccount(id) }, "核查登录")));
          }),
          biliAccountNotice ? h("div", { className: "scu-hint" }, biliAccountNotice) : null,
          qr ? h("div", { style: { marginTop: "10px", padding: "10px", border: "1px solid var(--dsw-alias-border-l1)", borderRadius: "8px" } },
            h("h4", null, qr.target === "fish" ? "扫码绑定小肥鱼的 B站 账号" : "扫码登录主人的 B站 账号"),
            qr.phase === "starting" ? h("div", { className: "scu-hint" }, "正在打开 B站 登录页并取二维码…") : null,
            (qr.phase === "waiting" || qr.phase === "scanned") ? h("div", null,
              h("img", { src: qr.image, alt: "B站登录二维码", style: { width: "220px", height: "220px", display: "block", margin: "12px auto", background: "#fff", padding: "10px", borderRadius: "10px" } }),
              h("div", { className: "scu-hint", style: { textAlign: "center" } }, qr.phase === "scanned" ? "已扫码，请在手机上确认登录" : "打开 B站 App → 扫一扫 → 确认登录"),
              qr.expected?.mid ? h("div", { className: "scu-hint", style: { textAlign: "center" } }, `期望账号：${qr.expected.name || ""}（${qr.expected.mid}）`) : null) : null,
            qr.phase === "confirmed" ? h("div", null,
              h("p", { style: { textAlign: "center", fontWeight: 600 } }, "登录成功"),
              h("div", { className: "scu-hint", style: { textAlign: "center" } }, `${qr.account?.name || ""}（${qr.account?.mid || ""}）`)) : null,
            ["expired", "wrong-account", "failed", "error"].includes(qr.phase) ? h("div", null,
              h("p", { className: "scu-err" }, qr.phase === "expired" ? "二维码已过期" : (qr.error || "扫码失败"))) : null,
            h("div", { className: "scu-actions", style: { justifyContent: "center" } },
              (qr.phase === "waiting" || qr.phase === "scanned") ? null : h("button", { type: "button", className: "scu-btn", onClick: () => void startBiliQr(qr.target) }, "重新生成"),
              h("button", { type: "button", className: "scu-btn", onClick: () => void closeBiliQr() }, qr.phase === "confirmed" ? "完成" : "取消"))) : null);
      }

      const PAGE_VIEWS = {
        model: () => modelView(),
        memory: (m) => (m ? memoryView(m) : null),
        characters: () => charactersView(),
        watch: () => watchView(),
        diary: (m) => (m ? diaryView(m) : null),
        knowledge: (m) => (m ? knowledgeView(m) : null),
        diag: () => diagnosticsView(),
        voice: () => voiceView(),
        tokens: () => tokenView(),
        align: () => alignView(),
        bili: () => biliAccountView(),
        "all-params": () => h("div", { className: "scu-card" }, h("h4", null, "全部参数"), allParamsSearch()),
      };

      return h("div", { className: "scu-app" },
        h("style", null, CSS),
        h("div", { className: "scu-head" },
          h("h2", { className: "scu-title" }, "SurfCore 一体版"),
          h("p", { className: "scu-sub" }, "随 DSH 启停的统一 QQ、人物记忆、日记、梗百科、桌宠、语音、B站与豆包（画画、问答、闲聊）插件"),
          h("div", { className: "scu-actions", style: { marginTop: "0" } },
          h("button", {
              type: "button",
              className: "scu-btn",
              onClick: () => {
                const next = !simpleMode;
                try { localStorage.setItem("scu-simple-mode", next ? "1" : "0"); } catch {}
                setSimpleMode(next);
                setAdvOpen(!next);
              },
            }, simpleMode ? "当前：简易模式（点击切到高级）" : "当前：高级模式（点击切到简易）"))),
          personaPresetPicker({ marginTop: "8px" }),
        h("div", { className: "scu-tabs" }, schemaTabs.map((t) => h("button", {
          type: "button",
          key: t.id,
          className: "scu-tab" + (tab === t.id ? " on" : ""),
          onClick: () => { setTab(t.id); setGroup(""); setAdvOpen(!simpleMode); setActionNotice(""); },
        }, t.label))),
        h("div", { className: "scu-body" },
          err ? h("div", { className: "scu-err", style: { marginBottom: "8px" } }, "读取状态失败：" + err) : null,
          !data && !err ? h("div", { className: "scu-hint" }, "正在读取状态…") : null,
          data ? (tab === "overview" ? overview() : !schema ? h("div", { className: "scu-hint" }, "正在加载设置 schema…") : schemaTabView(activeTabDef)) : null),
        h("div", { className: "scu-actions scu-savebar" },
          h("button", { type: "button", className: "scu-btn", onClick: () => { void load(); if (tab === "model") void loadModelSync(); }, disabled: busy }, busy ? "刷新中…" : "刷新状态"),
          h("button", { type: "button", className: "scu-btn primary", onClick: () => void saveSettings(), disabled: saving || !Object.keys(draft).length }, saving ? "保存中…" : "保存配置"),
          Object.keys(draft).length ? h("span", { className: "scu-hint" }, `未保存修改 ${Object.keys(draft).length} 项`) : null,
          notice ? h("span", { className: "scu-hint" }, notice) : null,
          data?.dataDir ? h("span", { className: "scu-code" }, data.dataDir) : null));
    }

    function PetOverlay() {
      const [petInfo, setPetInfo] = useState(null);
      const [open, setOpen] = useState(false);
      const [messages, setMessages] = useState([]);
      const [text, setText] = useState("");
      const [busy, setBusy] = useState(false);

      useEffect(() => {
        let alive = true;
        const load = async () => {
          try {
            const res = await fetch(`${API}/overview`, { cache: "no-store" });
            const body = await res.json();
            if (alive) setPetInfo(body.modules?.find((m) => m.id === "pet") ?? null);
          } catch {}
        };
        void load();
        const timer = setInterval(load, 20000);
        return () => { alive = false; clearInterval(timer); };
      }, []);

      const enabled = petInfo?.state === "ready" && !petInfo?.status?.delegated && !window.__SCU_PET_UI_APPLIED__;
      if (!enabled) return null;
      const name = petInfo.status?.pets?.[0]?.name || "桌宠";

      async function send() {
        const say = text.trim();
        if (!say || busy) return;
        setBusy(true);
        setText("");
        setMessages((prev) => [...prev, { who: "me", text: say }]);
        try {
          const res = await fetch(`${API}/pet/chat`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ text: say }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
          setMessages((prev) => [...prev, { who: "pet", text: body.reply || "……" }]);
        } catch (e) {
          setMessages((prev) => [...prev, { who: "pet", text: "（暂时没听清：" + String(e?.message || e) + "）" }]);
        } finally { setBusy(false); }
      }

      return h("div", { className: "scu-pet" },
        h("button", { type: "button", className: "scu-pet-fab", title: name, onClick: () => setOpen((v) => !v) }, "🐟"),
        open ? h("div", { className: "scu-pet-panel" },
          h("div", { className: "scu-actions", style: { marginTop: 0, marginBottom: "6px" } }, h("strong", null, name), h("span", { className: "scu-hint" }, "基础桌宠对话")),
          h("div", { className: "scu-pet-log" }, messages.map((m, i) => h("div", { key: i, className: "scu-pet-bubble" + (m.who === "me" ? " me" : "") }, m.text))),
          h("div", { className: "scu-pet-row" },
            h("input", { className: "scu-input", value: text, onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === "Enter") void send(); }, placeholder: "和桌宠说一句…" }),
            h("button", { type: "button", className: "scu-btn", onClick: () => void send(), disabled: busy }, busy ? "…" : "发"))
        ) : null);
    }

    function PetVoiceOverlay() {
      const [petVoice, setPetVoice] = useState({ ready: false, id: "", name: "桌宠" });
      const [voiceState, setVoiceState] = useState("idle");
      const [voiceHint, setVoiceHint] = useState("");
      const petVoiceRef = useRef({ ready: false, id: "", name: "桌宠" });
      const voiceStateRef = useRef("idle");
      const voiceRef = useRef(null);
      const streamRef = useRef(null);
      const audioRef = useRef(null);

      function setUiState(next, hint) {
        voiceStateRef.current = next;
        setVoiceState(next);
        if (hint !== undefined) setVoiceHint(hint);
      }

      useEffect(() => {
        let alive = true;
        const load = async () => {
          try {
            const res = await fetch(`${API}/overview`, { cache: "no-store" });
            const body = await res.json();
            const p = (body.modules ?? []).find((m) => m.id === "pet");
            const ready = Boolean(p && p.state === "ready" && !p.status?.delegated);
            const id = p?.status?.pets?.[0]?.id || "";
            const name = p?.status?.pets?.[0]?.name || "桌宠";
            if (alive) {
              const next = { ready, id, name };
              petVoiceRef.current = next;
              setPetVoice(next);
            }
          } catch {}
        };
        void load();
        const timer = setInterval(load, 20000);
        return () => { alive = false; clearInterval(timer); };
      }, []);

      async function broadcastPet(text, duration = 60000) {
        const id = petVoiceRef.current.id;
        if (!id) return false;
        try {
          const res = await fetch(`/dsh-pet-dshwe-7340/broadcast?pet=${encodeURIComponent(id)}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: String(text), duration }),
          });
          return res.ok;
        } catch { return false; }
      }

      async function clearPetBubble() {
        const id = petVoiceRef.current.id;
        if (!id) return;
        try {
          await fetch(`/dsh-pet-dshwe-7340/bubble/clear?pet=${encodeURIComponent(id)}`, { method: "POST" });
        } catch {}
      }

      function playBeep() {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          const ac = new AC();
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          osc.type = "sine";
          osc.frequency.value = 880;
          const t = ac.currentTime;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          osc.connect(gain);
          gain.connect(ac.destination);
          osc.start(t);
          osc.stop(t + 0.13);
          setTimeout(() => { try { void ac.close(); } catch {} }, 700);
        } catch {}
      }

      async function speakPetReply(text) {
        try {
          audioRef.current?.pause?.();
          const res = await fetch("/dsh-pet-dshwe-7340/voice/speak", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: String(text).slice(0, 500) }),
          });
          if (!res.ok) return;
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioRef.current = audio;
          audio.onended = () => URL.revokeObjectURL(url);
          await audio.play().catch(() => {});
        } catch {}
      }

      function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || "").replace(/^data:[^,]+,/, ""));
          reader.onerror = () => reject(reader.error || new Error("读取录音失败"));
          reader.readAsDataURL(blob);
        });
      }

      async function handleRecorded(session) {
        try {
          const blob = new Blob(session.chunks, { type: session.recorder.mimeType || "audio/webm" });
          if (!blob.size) throw new Error("empty audio");
          const audio = await blobToBase64(blob);
          const tr = await fetch(`${API}/pet/voice/transcribe`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ audio, mime: blob.type, durationMs: Date.now() - session.startedAt }),
          });
          const tb = await tr.json().catch(() => ({}));
          const said = String(tb.text || "").trim();
          if (!tr.ok || tb.ok === false || !said) throw new Error(tb.error || "empty transcript");
          const cr = await fetch(`${API}/pet/chat`, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ text: said }),
          });
          const cb = await cr.json().catch(() => ({}));
          if (!cr.ok || cb.ok === false) throw new Error(cb.error || "pet chat failed");
          const reply = String(cb.reply || "").trim() || "……";
          setUiState("replying", reply);
          await broadcastPet(reply, 20000);
          await speakPetReply(reply);
          setUiState("idle", "");
        } catch (e) {
          console.warn("[surfcore-unified] pet voice failed", e);
          setUiState("idle", "");
          void clearPetBubble();
        }
      }

      function finishRecording(session, cancelled) {
        if (!session || session.finished) return;
        session.finished = true;
        voiceRef.current = null;
        try { clearInterval(session.timer); } catch {}
        try { void session.audioCtx.close(); } catch {}
        if (cancelled) {
          session.cancelled = true;
          try { if (session.recorder.state !== "inactive") session.recorder.stop(); } catch {}
          setUiState("idle", "");
          void clearPetBubble();
          return;
        }
        setUiState("thinking", "收到，容我想想");
        void broadcastPet("收到，容我想想", 60000);
        try {
          if (session.recorder.state !== "inactive") session.recorder.stop();
          else void handleRecorded(session);
        } catch { void handleRecorded(session); }
      }

      async function startVoice() {
        if (!petVoiceRef.current.ready || voiceStateRef.current !== "idle" || voiceRef.current) return;
        setUiState("starting", "🎤 在听…");
        void broadcastPet("🎤 在听…", 60000);
        let session = null;
        try {
          let stream = streamRef.current;
          if (!stream || !stream.active) {
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
            streamRef.current = stream;
          }
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) throw new Error("AudioContext unavailable");
          const ac = new AC();
          const source = ac.createMediaStreamSource(stream);
          const analyser = ac.createAnalyser();
          analyser.fftSize = 2048;
          analyser.smoothingTimeConstant = 0.4;
          source.connect(analyser);
          let mime = "audio/webm";
          try { if (window.MediaRecorder && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) mime = "audio/webm;codecs=opus"; } catch {}
          const recorder = new MediaRecorder(stream, { mimeType: mime });
          const chunks = [];
          recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
          session = { audioCtx: ac, analyser, recorder, chunks, timer: null, finished: false, cancelled: false, heard: false, silenceStart: 0, startedAt: Date.now() };
          recorder.onstop = () => { if (!session.cancelled) void handleRecorded(session); };
          recorder.start();
          playBeep();
          voiceRef.current = session;
          setUiState("listening", "🎤 在听…");
          void broadcastPet("🎤 在听…", 60000);
          const samples = new Float32Array(analyser.fftSize);
          const started = Date.now();
          session.startedAt = started;
          session.timer = setInterval(() => {
            if (session.finished) return;
            try {
              analyser.getFloatTimeDomainData(samples);
              let sum = 0;
              for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
              const rms = Math.sqrt(sum / samples.length);
              const t = Date.now();
              if (rms > 0.02) { session.heard = true; session.silenceStart = 0; }
              else if (session.heard) {
                if (!session.silenceStart) session.silenceStart = t;
                if (t - session.silenceStart >= 1000) finishRecording(session, false);
              }
              if (!session.heard && t - started >= 3000) finishRecording(session, true);
              else if (t - started >= 30000) finishRecording(session, false);
            } catch {}
          }, 50);
        } catch (e) {
          console.warn("[surfcore-unified] pet voice start failed", e);
          if (session) { try { clearInterval(session.timer); } catch {} try { void session.audioCtx.close(); } catch {} }
          try { streamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch {}
          streamRef.current = null;
          voiceRef.current = null;
          setUiState("idle", "");
          void clearPetBubble();
        }
      }

      useEffect(() => {
        const onKeyDown = (e) => {
          if (!e.ctrlKey || !e.altKey || e.code !== "KeyZ") return;
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat) return;
          if (voiceStateRef.current === "idle") void startVoice();
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
      }, []);

      useEffect(() => () => {
        try { if (voiceRef.current?.timer) clearInterval(voiceRef.current.timer); } catch {}
        try { void voiceRef.current?.audioCtx?.close?.(); } catch {}
        try { streamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch {}
        try { audioRef.current?.pause?.(); } catch {}
      }, []);

      if (!petVoice.ready) return null;
      const recording = voiceState === "listening";
      return h("div", { className: "scu-pet-voice" },
        voiceHint ? h("div", { className: "scu-pet-voice-bubble" }, voiceHint) : null,
        h("button", {
          type: "button",
          className: "scu-pet-voice-btn" + (recording ? " rec" : ""),
          title: "语音输入 Ctrl+Alt+Z",
          disabled: voiceState !== "idle",
          onClick: () => void startVoice(),
        }, recording ? "🎤 在听…" : "🎤 语音")
      );
    }

    async function loadVendorPetUi(ctx) {
      if (window.__SCU_PET_UI_APPLIED__) return;
      try {
        window.__SCU_EMBED_PET_SETTINGS__ = true;
        const res = await fetch(`${API}/overview`, { cache: "no-store" });
        const body = await res.json();
        const pet = body.modules?.find((m) => m.id === "pet");
        if (!pet || pet.state !== "ready" || pet.status?.delegated || !pet.status?.vendorUi) return;
        const mod = await import(`/dsh-surfcore-unified/pet-client.js?v=${Date.now()}`);
        const factory = mod?.default;
        if (typeof factory !== "function") return;
        const petModule = factory(require);
        petModule?.apply?.(ctx);
        if (petModule?.PetConfigSection) {
          window.__SCU_PET_CONFIG_SECTION__ = petModule.PetConfigSection;
          window.__SCU_PET_UI_ERROR__ = "";
          window.dispatchEvent(new Event("scu-pet-config-ready"));
        } else {
          throw new Error("vendor pet client 没有导出 PetConfigSection");
        }
        window.__SCU_PET_UI_APPLIED__ = true;
      } catch (e) {
        window.__SCU_PET_UI_ERROR__ = String(e?.stack || e);
        window.dispatchEvent(new Event("scu-pet-config-ready"));
        console.warn("[surfcore-unified] pet client load failed", e);
      }
    }

    const inject = ["slots", "locale", "connection", "remote", "remote.commands", "commandUi"];
    function apply(ctx) {
      ctx.effect(
        () => ctx.slots.inject("settings.section", () => ctx.slots.register(
          { name: "settings.section", id: "surfcore-unified", order: 8, label: () => "SurfCore 一体版" },
          UnifiedSettings,
        ), "surfcore-unified: settings section"),
        "surfcore-unified: settings section",
      );
      ctx.effect(
        () => ctx.slots.inject("shell.overlay", () => ctx.slots.register(
          { name: "shell.overlay", id: "surfcore-unified-pet", order: 999 },
          PetOverlay,
        ), "surfcore-unified: pet overlay"),
        "surfcore-unified: pet overlay",
      );
      const startVendorPetUi = () => { void loadVendorPetUi(ctx); };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(startVendorPetUi, { timeout: 2000 });
      } else {
        setTimeout(startVendorPetUi, 0);
      }
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.UnifiedSettings = UnifiedSettings;
    exports.PetOverlay = PetOverlay;
    exports.PetVoiceOverlay = PetVoiceOverlay;
    return module.exports;
  },
});
