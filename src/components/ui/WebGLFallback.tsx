import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useExhibitionStore } from '../../stores/useExhibitionStore';

export function WebGLFallback() {
  const contextLost = useExhibitionStore((s) => s.contextLost);

  if (!contextLost) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0c10]/95 p-6 backdrop-blur-md">
      <div className="w-full max-w-sm rounded-2xl border border-amber-400/30 bg-[#12151e] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-base font-medium text-stone-100">3D 渲染上下文已暂停恢复中</h2>
        <p className="mt-2 text-xs leading-relaxed text-stone-400">
          检测到当前设备显存紧张或 WebGL 上下文中断（常见于移动端后台切换）。系统已自动切换至轻量渲染模式以保障稳定运行。
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-medium text-stone-950 transition hover:bg-amber-300 active:scale-95"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>以节能画质重新加载展厅</span>
        </button>
      </div>
    </div>
  );
}
