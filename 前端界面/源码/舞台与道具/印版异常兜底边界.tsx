import React from "react";

interface BroadsheetErrorBoundaryProps {
  children: React.ReactNode;
}

interface BroadsheetErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * 复古亚麻大报全局运行时兜底边界（任何子版面异常均优雅降级，避免整页白屏）
 */
export class BroadsheetErrorBoundary extends React.Component<
  BroadsheetErrorBoundaryProps,
  BroadsheetErrorBoundaryState
> {
  constructor(props: BroadsheetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): BroadsheetErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "版面排版引擎遇到意外中断"
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // 仅在开发控制台记录诊断堆栈，不打扰读者界面
    console.error("[BroadsheetErrorBoundary]", error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: "" });
    window.location.reload();
  };

  private handleResetHome = () => {
    try {
      const cleanUrl = `${window.location.origin}${window.location.pathname}?skipIntro=1`;
      window.location.assign(cleanUrl);
    } catch {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="broadsheet-error-backdrop" role="alertdialog" aria-labelledby="errorPlateTitle">
        <div className="broadsheet-error-card">
          <div className="broadsheet-error-inner">
            <div className="broadsheet-error-seal" aria-hidden="true">
              <span>印版</span>
              <span>暂歇</span>
            </div>
            <p className="broadsheet-error-kicker">LINEN BROADSHEET · SAFE RECOVERY</p>
            <h1 className="broadsheet-error-title" id="errorPlateTitle">
              印版暂歇 · 重新装载
            </h1>
            <p className="broadsheet-error-desc">
              当前大报排版遇到了一点临时小波折，你的本地打卡记录与偏好均已安全保留，不会丢失。
            </p>
            {this.state.errorMessage ? (
              <div className="broadsheet-error-detail">{this.state.errorMessage}</div>
            ) : null}
            <div className="broadsheet-error-actions">
              <button
                type="button"
                className="action-btn is-primary"
                onClick={this.handleReload}
              >
                重新装载当前版面
              </button>
              <button
                type="button"
                className="action-btn"
                onClick={this.handleResetHome}
              >
                回到 00 头版首页
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
