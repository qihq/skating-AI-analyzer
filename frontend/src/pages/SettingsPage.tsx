import axios from "axios";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  ApiConnectionTestResponse,
  BackupFile,
  createBackup,
  fetchBackups,
  fetchPersonTrackerRuntimeStatus,
  fetchPoseRuntimeStatus,
  fetchSkaters,
  fetchStorageStats,
  fetchSystemInfo,
  PersonTrackerRuntimeStatus,
  PoseRuntimeStatus,
  restoreBackup,
  Skater,
  StorageStats,
  SystemInfo,
  testActiveApiConnection,
  updateSkater,
} from "../api/client";
import { useAppMode } from "../components/AppModeContext";
import "./preferences.css";
import { getAnalysisErrorMessage } from "../constants/analysisErrors";
import { parseApiDate } from "../utils/datetime";
import SubmitButton from "../modern/SubmitButton";

const groups = [
  ["/settings?section=profiles", "家庭档案", "昵称、头像和出生年份"],
  ["/parent/setup", "家长 PIN", ""],
  ["/settings/api", "API 设置", "服务商、模型、密钥与连接测试"],
  ["/settings?section=data", "数据管理", "备份、恢复与存储空间"],
  ["/settings?section=runtime", "分析服务", "姿态识别、人物追踪与连接状态"],
] as const;

export default function SettingsPage({device, onProfileSaved}: {device?: ReactNode; onProfileSaved?:()=>void}) {
  const [params] = useSearchParams();
  const {hasPin, isParentMode, switchToChildMode} = useAppMode();
  const section = params.get("section");
  if (section === "profiles" || section === "data" || section === "runtime") {
    return <div className="ice-settings">
      <Link className="ice-back" to="/settings" replace>返回设置</Link>
      <SettingsDetail key={section} section={section} onProfileSaved={onProfileSaved}/>
    </div>;
  }
  return <div className="ice-settings">
    <header><h1>设置</h1>
      {isParentMode && <button type="button" onClick={switchToChildMode}>锁定家长权限</button>}
    </header>
    <nav aria-label="家庭设置" className="ice-links">
      {groups.map(([to,title,description]) =>
        <Link key={to} to={to} state={{fromSettings:true}}>
          <span><strong>{title}</strong><small>{description || (hasPin === null ? "查看安全设置" : hasPin ? "修改家长 PIN" : "首次设置家长 PIN")}</small></span>
        </Link>)}
      {device === undefined && <Link to="/me?view=appearance">外观与主题</Link>}
    </nav>
    {device}
    <details><summary>高级工具</summary>
      <nav className="ice-links" aria-label="高级工具">
        <Link to="/debug">诊断调试</Link>
        <Link to="/golden">关键帧标注</Link>
        <Link to="/me/advanced?tool=shadow">运行状态</Link>
        <Link to="/me/advanced?tool=observations">候选观察</Link>
        {device === undefined && <Link to="/me?view=about">关于 IceBuddy</Link>}
      </nav>
    </details>
  </div>;
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatMegabytes(value: number) {
  return `${value.toFixed(1)} MB`;
}

function formatDate(dateString: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parseApiDate(dateString));
}

function SettingsDetail({section, onProfileSaved}: {onProfileSaved?:()=>void; section: "profiles" | "data" | "runtime"}) {
  const { isParentMode, enterParentMode } = useAppMode();
  const [loading, setLoading] = useState(true);
  const [skaters, setSkaters] = useState<Skater[]>([]);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [poseRuntime, setPoseRuntime] = useState<PoseRuntimeStatus | null>(null);
  const [personTrackerRuntime, setPersonTrackerRuntime] = useState<PersonTrackerRuntimeStatus | null>(null);
  const [isPoseRuntimeLoading, setIsPoseRuntimeLoading] = useState(false);
  const [isPersonTrackerRuntimeLoading, setIsPersonTrackerRuntimeLoading] = useState(false);
  const [poseRuntimeCheckedAt, setPoseRuntimeCheckedAt] = useState<string | null>(null);
  const [personTrackerRuntimeCheckedAt, setPersonTrackerRuntimeCheckedAt] = useState<string | null>(null);
  const [poseRuntimeError, setPoseRuntimeError] = useState<string | null>(null);
  const [personTrackerRuntimeError, setPersonTrackerRuntimeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingSkaterId, setSavingSkaterId] = useState<string | null>(null);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [restoringFilename, setRestoringFilename] = useState<string | null>(null);
  const [apiTestResult, setApiTestResult] = useState<ApiConnectionTestResponse | null>(null);
  const [isTestingApi, setIsTestingApi] = useState(false);


  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 2600);
  };

  const loadSettingsOverviewData = async () => {
    if (section === "profiles") {
      setSkaters(await fetchSkaters());
      return;
    }
    const [systemData, storageData, backupData] = await Promise.all([
      fetchSystemInfo(), fetchStorageStats(), fetchBackups(),
    ]);
    setSystemInfo(systemData);
    setStorageStats(storageData);
    setBackups(backupData);
  };

  const loadPoseRuntimeData = async (isCancelled?: () => boolean) => {
    setIsPoseRuntimeLoading(true);
    setPoseRuntimeError(null);
    try {
      const poseRuntimeResult = await fetchPoseRuntimeStatus();
      if (isCancelled?.()) {
        return;
      }
      setPoseRuntime(poseRuntimeResult);
      setPoseRuntimeCheckedAt(new Date().toISOString());
    } catch {
      if (isCancelled?.()) {
        return;
      }
      setPoseRuntimeError("暂时无法读取姿态运行时状态，可以稍后重试。");
    } finally {
      if (!isCancelled?.()) {
        setIsPoseRuntimeLoading(false);
      }
    }
  };

  const loadPersonTrackerRuntimeData = async (isCancelled?: () => boolean) => {
    setIsPersonTrackerRuntimeLoading(true);
    setPersonTrackerRuntimeError(null);
    try {
      const result = await fetchPersonTrackerRuntimeStatus();
      if (isCancelled?.()) {
        return;
      }
      setPersonTrackerRuntime(result);
      setPersonTrackerRuntimeCheckedAt(new Date().toISOString());
    } catch {
      if (isCancelled?.()) {
        return;
      }
      setPersonTrackerRuntime(null);
      setPersonTrackerRuntimeError("暂时无法读取 YOLO 目标追踪状态，可以稍后重试。");
    } finally {
      if (!isCancelled?.()) {
        setIsPersonTrackerRuntimeLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!isParentMode) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    const load = async () => {
      try {
        if (section !== "runtime") {
          await loadSettingsOverviewData();
          return;
        }
        if (cancelled) {
          return;
        }
        await Promise.all([loadPoseRuntimeData(() => cancelled), loadPersonTrackerRuntimeData(() => cancelled)]);
      } catch {
        if (!cancelled) {
          setError("家长设置加载失败，请稍后重试。");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isParentMode]);

  const handleSkaterChange = (skaterId: string, field: "display_name" | "avatar_emoji" | "birth_year", value: string) => {
    setSkaters((current) =>
      current.map((skater) =>
        skater.id === skaterId
          ? {
              ...skater,
              [field]: field === "birth_year" ? Number(value || skater.birth_year) : value,
            }
          : skater,
      ),
    );
  };

  const handleSkaterSave = async (skater: Skater) => {
    setSavingSkaterId(skater.id);
    setError(null);
    try {
      const updated = await updateSkater(skater.id, {
        display_name: skater.display_name,
        avatar_emoji: skater.avatar_emoji,
        birth_year: skater.birth_year,
      });
      setSkaters((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      onProfileSaved?.();
      showNotice(`已保存 ${updated.display_name || updated.name} 的展示信息。`);
    } catch (requestError) {
      if (axios.isAxiosError(requestError)) {
        setError(String(requestError.response?.data?.detail ?? "选手信息保存失败。"));
      } else {
        setError("选手信息保存失败。");
      }
    } finally {
      setSavingSkaterId(null);
    }
  };

  const handleCreateBackup = async () => {
    setIsCreatingBackup(true);
    setError(null);
    try {
      const result = await createBackup();
      await loadSettingsOverviewData();
      showNotice(`${result.filename} 已创建。`);
    } catch (requestError) {
      if (axios.isAxiosError(requestError)) {
        setError(String(requestError.response?.data?.detail ?? "手动备份失败。"));
      } else {
        setError("手动备份失败。");
      }
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    const confirmed = window.confirm(`确认恢复备份“${filename}”吗？这会覆盖当前 data 数据。`);
    if (!confirmed) {
      return;
    }

    setRestoringFilename(filename);
    setError(null);
    try {
      const result = await restoreBackup(filename);
      await loadSettingsOverviewData();
      showNotice(result.detail);
    } catch (requestError) {
      if (axios.isAxiosError(requestError)) {
        setError(String(requestError.response?.data?.detail ?? "恢复备份失败。"));
      } else {
        setError("恢复备份失败。");
      }
    } finally {
      setRestoringFilename(null);
    }
  };

  const handleTestApi = async () => {
    setIsTestingApi(true);
    setError(null);
    try {
      const result = await testActiveApiConnection();
      setApiTestResult(result);
      if (result.status === "ok") {
        showNotice(`API 连接正常（延迟 ${result.latency_ms ?? 0}ms）。`);
      }
    } catch (requestError) {
      if (axios.isAxiosError(requestError)) {
        setError(String(requestError.response?.data?.detail ?? "API 连接测试失败。"));
      } else {
        setError("API 连接测试失败。");
      }
    } finally {
      setIsTestingApi(false);
    }
  };

  const poseModeLabel =
    !poseRuntime && isPoseRuntimeLoading
      ? "正在检查模型状态"
      : poseRuntime?.mode === "multi_pose"
        ? "二期多姿态已启用"
        : poseRuntime
          ? "当前为一期兼容模式"
          : "运行时状态暂不可用";
  const poseModeBadgeClass =
    !poseRuntime && isPoseRuntimeLoading
      ? "border-blue-200 bg-blue-50 text-blue-700"
      : poseRuntime?.mode === "multi_pose"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-amber-200 bg-amber-50 text-amber-700";
  const poseReasonText =
    !poseRuntime && isPoseRuntimeLoading
      ? "正在读取运行时配置，这一步不会重复加载模型。"
      : poseRuntime?.reason === "configured"
        ? "模型已就绪，设置页这里只是在检查状态，不会重复加载模型。"
        : poseRuntime?.reason === "missing_model_file"
          ? "已配置模型路径，但当前挂载目录里没有可读取的 .task 文件。"
          : poseRuntime
            ? "尚未配置模型路径，系统会继续使用一期单人裁剪 Pose。"
            : poseRuntimeError ?? "暂时无法读取姿态运行时状态，可以稍后重试。";
  const poseNextStepText =
    !poseRuntime && isPoseRuntimeLoading
      ? "这里只会返回配置检查结果，不会像视频分析时那样触发多姿态推理。"
      : poseRuntime?.mode === "multi_pose"
        ? "当前环境已经具备二期主滑手多候选能力，可以直接去上传分析页验证多人场景。"
        : "将模型文件放入 ./models/pose_landmarker_heavy.task，并在 .env 中设置 MEDIAPIPE_POSE_TASK_PATH=/models/pose_landmarker_heavy.task 后重启服务。";
  const posePathText = !poseRuntime && isPoseRuntimeLoading ? "检查中..." : poseRuntime?.model_path ?? "未设置";
  const poseRuntimeCheckedText =
    poseRuntimeCheckedAt
      ? `上次检查：${formatDate(poseRuntimeCheckedAt)}`
      : isPoseRuntimeLoading
        ? "正在检查运行时状态..."
        : "尚未完成检查";
  const poseRuntimeModeText =
    !poseRuntime && isPoseRuntimeLoading
      ? "checking"
      : poseRuntime?.mode === "multi_pose"
        ? "multi_pose"
        : poseRuntime
          ? "fallback_single_pose"
          : "--";
  const trackerDependenciesMissing = personTrackerRuntime?.dependencies_ready === false;
  const trackerModeLabel =
    !personTrackerRuntime && isPersonTrackerRuntimeLoading
      ? "正在检查 YOLO 状态"
      : trackerDependenciesMissing
        ? "YOLO dependencies missing"
        : personTrackerRuntime?.model_exists || personTrackerRuntime?.mounted_default_exists
        ? "YOLO 权重已就绪"
        : personTrackerRuntime
          ? "将尝试自动下载 YOLO"
          : "YOLO 状态暂不可用";
  const trackerBadgeClass =
    !personTrackerRuntime && isPersonTrackerRuntimeLoading
      ? "border-blue-200 bg-blue-50 text-blue-700"
      : trackerDependenciesMissing
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : personTrackerRuntime?.model_exists || personTrackerRuntime?.mounted_default_exists
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-amber-200 bg-amber-50 text-amber-700";
  const trackerPathText =
    !personTrackerRuntime && isPersonTrackerRuntimeLoading ? "检查中..." : personTrackerRuntime?.model_path ?? "/models/yolov8n.pt";
  const trackerReasonText =
    !personTrackerRuntime && isPersonTrackerRuntimeLoading
      ? "正在读取 YOLO 目标追踪配置。"
      : personTrackerRuntime?.reason === "missing_dependencies"
        ? "YOLO 权重文件存在，但后端 Python 环境缺少 ultralytics 或 supervision，分析会回退到 CSRT。"
        : personTrackerRuntime?.reason === "configured"
          ? "已通过环境变量指定 YOLO 权重路径。"
          : personTrackerRuntime?.reason === "mounted_default"
            ? "已在默认挂载路径找到 yolov8n.pt。"
            : personTrackerRuntime?.reason === "missing_model_file"
              ? "已设置 YOLO 权重路径，但该文件当前不可读。"
              : personTrackerRuntimeError ?? "未找到挂载权重；首次分析时 Ultralytics 会尝试联网下载 yolov8n.pt。";
  const trackerRuntimeCheckedText =
    personTrackerRuntimeCheckedAt
      ? `上次检查：${formatDate(personTrackerRuntimeCheckedAt)}`
      : isPersonTrackerRuntimeLoading
        ? "正在检查 YOLO 状态..."
        : "尚未完成 YOLO 检查";

  if (!isParentMode) {
    return (
      <div className="space-y-6">
        <section className="app-card mx-auto max-w-3xl p-8 text-center tablet:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.32em] text-blue-500">Parent Settings</p>
          <h1 className="mt-4 text-3xl font-semibold text-slate-900 tablet:text-4xl">家长设置</h1>
          <p className="mt-4 text-base leading-8 text-slate-500">
            请先验证家长身份。
          </p>
          <button
            type="button"
            onClick={() => void enterParentMode()}
            className="mt-8 min-h-[48px] rounded-full bg-blue-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-600"
          >
            进入家长模式
          </button>
        </section>
      </div>
    );
  }

  if (loading) return <p role="status">正在读取设置…</p>;
  return (
    <div className="space-y-6">
      {notice ? <div role="status" className="rounded-[24px] border border-blue-100 bg-blue-50 px-5 py-4 text-sm text-blue-700">{notice}</div> : null}
      {error ? <div role="alert" className="rounded-[24px] border border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-600">{error}</div> : null}


      {section === "runtime" && <>
          <section className="app-card p-6 tablet:p-7">
            <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Pose Runtime</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">姿态与追踪</h2>
                <p className="mt-3 text-sm leading-7 text-slate-500">
                  这里可以直接确认当前环境是否真正启用了二期多姿态模型，以及为什么会回落到一期兼容模式。
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-3 tablet:justify-end">
                <div className={`inline-flex rounded-full border px-4 py-2 text-sm font-semibold ${poseModeBadgeClass}`}>
                  {poseModeLabel}
                </div>
                <button
                  type="button"
                  onClick={() => void loadPoseRuntimeData()}
                  disabled={isPoseRuntimeLoading}
                  className="min-h-[42px] rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isPoseRuntimeLoading ? "检查中..." : "重新检查"}
                </button>
              </div>
            </div>

            <p className="mt-4 text-sm text-slate-500">{poseRuntimeCheckedText}</p>
            {poseRuntimeError ? <p className="mt-2 text-sm text-amber-600">{poseRuntimeError}</p> : null}

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="stat-panel">
                <p className="stat-label">运行模式</p>
                <p className="stat-value break-all text-[1.1rem]">{poseRuntimeModeText}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">多姿态上限</p>
                <p className="stat-value">{!poseRuntime && isPoseRuntimeLoading ? "--" : poseRuntime?.num_poses ?? 4}</p>
              </div>
            </div>

            <div className="mt-4 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-700">模型路径</p>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
                  {poseRuntime?.configured ? "已配置" : "未配置"}
                </p>
              </div>
              <p className="mt-3 break-all rounded-[18px] bg-white px-4 py-3 font-mono text-xs leading-6 text-slate-600">
                {posePathText}
              </p>
              <div className="mt-4 flex flex-wrap gap-3 text-sm">
                <span
                  className={`rounded-full px-3 py-1 font-medium ${
                    !poseRuntime && isPoseRuntimeLoading
                      ? "bg-blue-100 text-blue-700"
                      : poseRuntime?.model_exists
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {!poseRuntime && isPoseRuntimeLoading
                    ? "状态检查中"
                    : poseRuntime?.model_exists
                      ? "模型文件可读"
                      : "模型文件不可用"}
                </span>
                <span className="rounded-2xl bg-slate-200 px-3 py-2 font-medium leading-6 text-slate-600">{poseReasonText}</span>
              </div>
            </div>

            <div className="mt-4 rounded-[24px] border border-blue-100 bg-blue-50 p-5">
              <p className="text-sm font-semibold text-blue-700">启用说明</p>
              <p className="mt-2 text-sm leading-7 text-blue-700">{poseNextStepText}</p>
              <p className="mt-2 text-xs leading-6 text-blue-600">这里只是在读取配置和文件可用性，不会像正式分析那样触发模型推理。</p>
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div className="stat-panel"><dt className="stat-label">模型版本 / hash</dt><dd className="break-all text-xs text-slate-700">{poseRuntime?.model_version ?? "--"} · {poseRuntime?.model_hash ?? "--"}</dd></div>
              <div className="stat-panel"><dt className="stat-label">Legacy / V2 使用</dt><dd className="text-slate-700">{poseRuntime?.legacy_use ? "Legacy" : "—"} / {poseRuntime?.v2_use ? "V2" : "—"}</dd></div>
              <div className="stat-panel sm:col-span-2"><dt className="stat-label">依赖产物失效范围</dt><dd className="text-slate-700">{poseRuntime?.dependent_artifact_invalidation ?? "--"}</dd></div>
            </dl>

            <div className="mt-4 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-col gap-3 tablet:flex-row tablet:items-start tablet:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-800">YOLO 目标追踪权重</p>
                  <p className="mt-2 text-sm leading-7 text-slate-500">
                    ByteTrack 不需要模型；YOLO 使用 `yolov8n.pt` 检测人物，建议像 MediaPipe 一样挂载到 models 目录。
                  </p>
                </div>
                <div className="flex flex-wrap items-start gap-3 tablet:justify-end">
                  <span className={`inline-flex rounded-full border px-3 py-1 text-sm font-semibold ${trackerBadgeClass}`}>
                    {trackerModeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadPersonTrackerRuntimeData()}
                    disabled={isPersonTrackerRuntimeLoading}
                    className="min-h-[42px] rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isPersonTrackerRuntimeLoading ? "检查中..." : "重新检查"}
                  </button>
                </div>
              </div>
              <p className="mt-4 text-sm text-slate-500">{trackerRuntimeCheckedText}</p>
              {personTrackerRuntimeError ? <p className="mt-2 text-sm text-amber-600">{personTrackerRuntimeError}</p> : null}
              <p className="mt-4 break-all rounded-[18px] bg-white px-4 py-3 font-mono text-xs leading-6 text-slate-600">
                {trackerPathText}
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-[18px] bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">默认挂载路径</p>
                  <p className="mt-2 break-all font-mono text-xs text-slate-600">
                    {personTrackerRuntime?.mounted_default_path ?? "/models/yolov8n.pt"}
                  </p>
                </div>
                <div className="rounded-[18px] bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">环境变量</p>
                  <p className="mt-2 font-mono text-xs text-slate-600">
                    {personTrackerRuntime?.env_var ?? "YOLO_PERSON_MODEL_PATH"}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-7 text-slate-600">{trackerReasonText}</p>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/review" className="app-pill text-sm font-semibold">
                去上传页验证
              </Link>
              <Link to="/settings/api#provider-section-report" className="app-pill text-sm font-semibold">
                检查 API 配置
              </Link>
            </div>
          </section>
          <section className="app-card p-6 tablet:p-7">
            <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">API</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">API 配置</h2>
                <p className="mt-3 text-sm leading-7 text-slate-500">检查当前激活的视觉模型和报告模型是否连接正常，也可以进入 API 页面切换报告、Path A 和 Path B 的供应商。</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/settings/api#provider-section-report" className="app-pill text-sm font-semibold">
                  报告模型设置
                </Link>
                <Link to="/settings/api" className="app-pill text-sm font-semibold">
                  全部模型设置
                </Link>
                <button
                  type="button"
                  onClick={() => void handleTestApi()}
                  disabled={isTestingApi}
                  className="min-h-[44px] rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isTestingApi ? "连接中..." : "测试连接"}
                </button>
              </div>
            </div>

            <div className="mt-6 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
              {!apiTestResult ? (
                <p className="text-sm leading-7 text-slate-500">点击“测试连接”后，系统会用当前已保存的 API Key 发送一次极小请求，用来验证配置是否可用。</p>
              ) : apiTestResult.status === "ok" ? (
                <p className="text-sm font-medium text-emerald-700">连接正常（延迟 {apiTestResult.latency_ms ?? 0}ms）</p>
              ) : (
                <>
                  <p className="text-sm font-medium text-rose-600">
                    {getAnalysisErrorMessage(apiTestResult.error_code).title}
                    {apiTestResult.message ? `：${apiTestResult.message}` : ""}
                  </p>
                  <p className="mt-2 text-sm leading-7 text-slate-500">{getAnalysisErrorMessage(apiTestResult.error_code).hint}</p>
                </>
              )}
            </div>
          </section>

      </>}
      {section === "profiles" &&
          <section className="app-card p-6 tablet:p-7">
            <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Profiles</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">家庭档案</h2>
                <p className="mt-3 text-sm leading-7 text-slate-500">这里修改首页和报告页里展示的昵称、头像和出生年份。</p>
              </div>
              <div className="app-pill text-sm font-semibold text-slate-600">共 {skaters.length} 位选手</div>
            </div>

            <div className="mt-6 grid gap-4">
              {!skaters.length && !error && <p>还没有可编辑的选手档案。</p>}
              {skaters.map((skater) => (
                <article key={skater.id} className="rounded-[24px] border border-slate-200 bg-slate-50 p-4">
                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-slate-700">显示名</span>
                      <input
                        value={skater.display_name}
                        onChange={(event) => handleSkaterChange(skater.id, "display_name", event.target.value)}
                        className="app-input"
                        placeholder="显示名"
                      />
                    </label>
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-slate-700">头像 Emoji</span>
                      <input
                        value={skater.avatar_emoji}
                        onChange={(event) => handleSkaterChange(skater.id, "avatar_emoji", event.target.value)}
                        className="app-input"
                        placeholder="⛸️"
                      />
                    </label>
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-slate-700">出生年份</span>
                      <input
                        type="number"
                        value={skater.birth_year}
                        onChange={(event) => handleSkaterChange(skater.id, "birth_year", event.target.value)}
                        className="app-input"
                        placeholder="2021"
                      />
                    </label>
                  </div>

                  <div className="settings-row mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[20px]">
                    <p className="text-sm text-slate-500">内部名：{skater.name}</p>
                    <SubmitButton
                      onClick={() => void handleSkaterSave(skater)}
                      status={savingSkaterId === skater.id ? "submitting" : "idle"}
                      loadingLabel="保存中..."
                      className="min-h-[44px] rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {savingSkaterId === skater.id ? "保存中..." : "保存"}
                    </SubmitButton>
                  </div>
                </article>
              ))}
            </div>
          </section>
      }
      {section === "data" && <>
          <section className="app-card p-6 tablet:p-7">
            <div className="flex flex-col gap-4 tablet:flex-row tablet:items-center tablet:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Backup</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900">备份与恢复</h2>
                <p className="mt-3 text-sm leading-7 text-slate-500">支持手动触发备份，也可以从已有备份恢复本地 data 数据。</p>
              </div>
              <SubmitButton
                onClick={() => void handleCreateBackup()}
                status={isCreatingBackup ? "submitting" : "idle"}
                loadingLabel="备份中..."
                className="min-h-[46px] rounded-full bg-blue-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                立即备份
              </SubmitButton>
            </div>

            <div className="mt-5 space-y-3">
              {backups.length ? (
                backups.map((backup) => (
                  <article key={backup.filename} className="rounded-[22px] border border-slate-200 bg-slate-50 p-4">
                    <div className="settings-row flex flex-wrap items-center justify-between gap-3 rounded-[18px]">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{backup.filename}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          {formatDate(backup.created_at)} · {formatBytes(backup.size_bytes)}
                        </p>
                      </div>
                      <SubmitButton
                        onClick={() => void handleRestoreBackup(backup.filename)}
                        status={restoringFilename === backup.filename ? "submitting" : "idle"}
                        loadingLabel="恢复中..."
                        className="min-h-[42px] rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {restoringFilename === backup.filename ? "恢复中..." : "恢复"}
                      </SubmitButton>
                    </div>
                  </article>
                ))
              ) : (
                <div className="rounded-[22px] border border-dashed border-slate-200 bg-slate-50 px-5 py-6 text-sm leading-7 text-slate-500">
                  还没有手动备份。点击“立即备份”后，会在本地 `backups` 目录生成 zip 备份文件。
                </div>
              )}
            </div>
          </section>

          <section className="app-card p-6 tablet:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">System</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">系统占用</h2>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="stat-panel">
                <p className="stat-label">版本号</p>
                <p className="stat-value">{systemInfo?.version ?? "--"}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">数据库</p>
                <p className="stat-value">{systemInfo ? formatBytes(systemInfo.db_size_bytes) : "--"}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">上传区</p>
                <p className="stat-value">{storageStats ? formatMegabytes(storageStats.uploads_mb) : "--"}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">备份区</p>
                <p className="stat-value">{storageStats ? formatMegabytes(storageStats.backups_mb) : "--"}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">归档区</p>
                <p className="stat-value">{storageStats ? formatMegabytes(storageStats.archive_mb) : "--"}</p>
              </div>
              <div className="stat-panel">
                <p className="stat-label">总占用</p>
                <p className="stat-value">{storageStats ? formatMegabytes(storageStats.total_mb) : "--"}</p>
              </div>
            </div>

            <div className="settings-row mt-5 rounded-[24px] border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-medium text-slate-600">已归档视频</p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">{storageStats?.archived_count ?? "--"}</p>
            </div>
          </section>
      </>}
    </div>
  );
}
