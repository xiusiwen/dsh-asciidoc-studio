/**
 * AsciiDoc Studio — browser half.
 *
 * A split-pane editor: AsciiDoc source on the left, live self-contained HTML
 * preview on the right, with one-click PDF export and prompt-driven document
 * generation through the DSH default model. Registered as a sidebar icon plus
 * a `main` view, like the built-in contextual plugins.
 */
window.__ModuleLoader__.load({
  id: 'dsh-asciidoc-studio',
  factory(require) {
    var React = require('react')
    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect
    var useRef = React.useRef
    var useCallback = React.useCallback
    var useMemo = React.useMemo

    var BASE = '/asciidoc-studio'
    var API = BASE + '/api'
    var STORAGE_KEY = 'adstudio:doc:v1'
    var RENDER_TIMEOUT_MS = 20000
    var SUFFIXES = ['.adoc', '.asciidoc', '.ad']

    var SAMPLE = [
      '= 产品需求文档：智能客服工作台',
      ':toc:',
      ':toclevels: 2',
      '',
      '== 背景',
      '',
      '客服团队每天处理大量重复咨询，需要在一个工作台里完成',
      '会话接管、知识检索与工单流转。',
      '',
      'NOTE: 本文档由 AsciiDoc Studio 生成，可直接导出 PDF。',
      '',
      '== 总体架构',
      '',
      '[mermaid]',
      '----',
      'flowchart LR',
      '  User[用户] --> GW[接入网关]',
      '  GW --> Bot[智能机器人]',
      '  Bot --> KB[(知识库)]',
      '  Bot -->|转人工| Agent[人工坐席]',
      '----',
      '',
      '[drawio]',
      '----',
      '<mxGraphModel dx="900" dy="520"><root><mxCell id="0"/><mxCell id="1" parent="0"/>',
      '<mxCell id="2" value="Web 控制台" style="rounded=1;fillColor=#dae8fc;strokeColor=#6c8ebf" vertex="1" parent="1"><mxGeometry x="40" y="40" width="150" height="60" as="geometry"/></mxCell>',
      '<mxCell id="3" value="API 服务" style="rounded=1;fillColor=#d5e8d4;strokeColor=#82b366" vertex="1" parent="1"><mxGeometry x="270" y="40" width="150" height="60" as="geometry"/></mxCell>',
      '<mxCell id="4" value="PostgreSQL" style="shape=cylinder3;whiteSpace=wrap;fillColor=#ffe6cc;strokeColor=#d79b00" vertex="1" parent="1"><mxGeometry x="500" y="30" width="120" height="80" as="geometry"/></mxCell>',
      '<mxCell id="5" style="endArrow=block;html=1" edge="1" parent="1" source="2" target="3"><mxGeometry relative="1" as="geometry"/></mxCell>',
      '<mxCell id="6" style="endArrow=block;html=1" edge="1" parent="1" source="3" target="4"><mxGeometry relative="1" as="geometry"/></mxCell>',
      '</root></mxGraphModel>',
      '----',
      '',
      '== 功能清单',
      '',
      '[cols="2,1,3",options="header"]',
      '|===',
      '| 功能 | 优先级 | 说明',
      '| 实时预览 | P0 | 源码与渲染结果左右对照',
      '| 图表渲染 | P0 | Kroki 与 draw.io 双通道',
      '| PDF 导出 | P1 | 一键生成并内置预览',
      '| AI 写作 | P1 | 根据提示词生成整篇文档',
      '|===',
      '',
      '== 接口示例',
      '',
      '[source,json]',
      '----',
      '{ "sessionId": "abc", "channel": "web", "intent": "refund" }',
      '----',
      '',
      'TIP: 在右侧预览区滚动查看渲染效果，按 Ctrl+S 保存到工作区。',
    ].join('\n')

    var CSS = `
.adstudio-root {
  display: flex; flex-direction: column; height: 100%; min-height: 0;
  background: var(--dsw-alias-bg-base, #fff);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-family: var(--dsw-font-family, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 13px;
}
.adstudio-root * { box-sizing: border-box; }
.adstudio-bar {
  display: flex; align-items: center; gap: 8px; padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb);
  background: var(--dsw-alias-bg-layer-1, #fafafa);
  flex: none; flex-wrap: nowrap; overflow: hidden;
}
.adstudio-title { font-weight: 600; font-size: 13px; display: flex; align-items: center; gap: 6px; margin-right: 2px; white-space: nowrap; }
.adstudio-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-brand-primary, #4176e6); flex: none; }
.adstudio-dot.warn { background: var(--dsw-alias-state-warn-primary, #d29922); }
.adstudio-dot.err { background: var(--dsw-alias-state-error-primary, #d1242f); }
.adstudio-file {
  color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; min-width: 0;
  max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.adstudio-dirty { color: var(--dsw-alias-state-warn-primary, #b45309); font-size: 12px; }
.adstudio-spacer { flex: 1 1 auto; min-width: 4px; }
.adstudio-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.adstudio-btn {
  display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l1, #d8dee4); border-radius: 6px;
  background: var(--dsw-alias-bg-base, #fff); color: inherit; cursor: pointer;
  font-size: 12px; line-height: 1; white-space: nowrap; text-decoration: none;
  font-family: inherit;
}
.adstudio-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, #eceff3); border-color: var(--dsw-alias-border-l2, #c9d1da); }
.adstudio-btn:disabled { opacity: .5; cursor: default; }
.adstudio-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4176e6); outline-offset: 1px; }
.adstudio-btn.primary { background: var(--dsw-alias-brand-primary, #4176e6); border-color: transparent; color: #fff; }
/* 特异性必须压过 .adstudio-btn:hover:not(:disabled)，否则主按钮 hover 后变成白底白字/看不见 */
.adstudio-btn.primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary, #4176e6); border-color: transparent; color: #fff; filter: brightness(1.12); }
.adstudio-btn.danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #b42318) 12%, var(--dsw-alias-bg-base, #fff)); }
.adstudio-btn.danger { color: var(--dsw-alias-state-error-primary, #b42318); border-color: var(--dsw-alias-state-error-primary, #f3c2bf); }
.adstudio-body { flex: 1 1 auto; display: flex; min-height: 0; min-width: 0; }
.adstudio-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.adstudio-pane.editor { border-right: 1px solid var(--dsw-alias-border-l1, #e5e7eb); }
.adstudio-divider {
  flex: none; width: 6px; cursor: col-resize; background: transparent;
  position: relative; z-index: 2; touch-action: none;
}
.adstudio-divider::after {
  content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 1px;
  background: var(--dsw-alias-border-l1, #e5e7eb);
}
.adstudio-divider:hover::after, .adstudio-divider.dragging::after { background: var(--dsw-alias-brand-primary, #4176e6); left: 1px; width: 2px; }
.adstudio-divider:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4176e6); outline-offset: -1px; }
.adstudio-panehead {
  display: flex; align-items: center; gap: 8px; padding: 4px 10px; flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb);
  color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px;
  background: var(--dsw-alias-bg-layer-1, #fbfbfc); min-height: 26px;
}
.adstudio-editor-wrap { flex: 1 1 auto; display: flex; min-height: 0; }
.adstudio-gutter {
  flex: none; padding: 10px 6px 10px 10px; text-align: right; user-select: none;
  color: var(--dsw-alias-label-tertiary, #b0b6bd); font: 12px/1.62 var(--dsw-font-mono, ui-monospace, monospace);
  background: var(--dsw-alias-bg-layer-1, #fafafa); overflow: hidden;
}
.adstudio-gutter div { height: 19.44px; }
.adstudio-textarea {
  flex: 1 1 auto; resize: none; border: 0; outline: none; background: transparent;
  color: inherit; padding: 10px 12px; tab-size: 2;
  font: 12.5px/1.555 var(--dsw-font-mono, ui-monospace, "SFMono-Regular", Consolas, "Noto Sans Mono CJK SC", monospace);
  white-space: pre; overflow: auto; min-width: 0;
}
.adstudio-textarea::placeholder { color: var(--dsw-alias-label-tertiary, #9aa0a6); }
.adstudio-previewwrap { flex: 1 1 auto; position: relative; min-height: 0; background: var(--dsw-alias-bg-base, #fff); }
.adstudio-previewwrap iframe { width: 100%; height: 100%; border: 0; display: block; background: #fff; }
.adstudio-status {
  flex: none; display: flex; align-items: center; gap: 10px; padding: 3px 10px;
  border-top: 1px solid var(--dsw-alias-border-l1, #e5e7eb);
  color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px;
  background: var(--dsw-alias-bg-layer-1, #fafafa); min-height: 24px; overflow: hidden;
}
.adstudio-status > span { white-space: nowrap; }
.adstudio-status .adstudio-err { color: var(--dsw-alias-state-error-primary, #b42318); overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; }
.adstudio-warn {
  border-top: 1px solid var(--dsw-alias-state-warn-secondary, #f0d58c);
  background: var(--dsw-alias-state-warn-tertiary, rgba(210, 153, 34, .12));
  color: var(--dsw-alias-state-warn-primary, #8a6100);
  font-size: 11px; padding: 5px 10px; max-height: 84px; overflow: auto; flex: none;
  white-space: pre-wrap; word-break: break-word;
}
.adstudio-empty {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 8px; color: var(--dsw-alias-label-secondary, #8a9099);
  font-size: 12px; text-align: center; padding: 20px; background: transparent;
}
.adstudio-render-error {
  position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 3;
  background: var(--dsw-alias-bg-layer-1, #fff); color: inherit;
  border: 1px solid var(--dsw-alias-state-error-secondary, #f3c2bf); border-radius: 8px;
  padding: 10px 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, .14); display: flex; gap: 10px; align-items: flex-start;
}
.adstudio-render-error .adstudio-render-msg { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 1.5; word-break: break-word; }
.adstudio-render-error strong { display: block; margin-bottom: 2px; }
.adstudio-spin {
  width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dsw-alias-brand-secondary, rgba(65,118,230,.25));
  border-top-color: var(--dsw-alias-brand-primary, #4176e6); animation: adspin .8s linear infinite;
  display: inline-block; vertical-align: -2px;
}
@keyframes adspin { to { transform: rotate(360deg); } }
.adstudio-modal-mask {
  position: fixed; inset: 0; z-index: 60; background: rgba(15, 18, 22, .38);
  display: flex; align-items: center; justify-content: center; padding: 24px;
}
.adstudio-modal {
  width: min(720px, 100%); max-height: 86vh; display: flex; flex-direction: column;
  background: var(--dsw-alias-bg-base, #fff); color: inherit; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); box-shadow: 0 18px 48px rgba(0,0,0,.22);
  overflow: hidden;
}
.adstudio-modal:focus { outline: none; }
.adstudio-modal.wide { width: min(1040px, 100%); height: 86vh; }
.adstudio-modal-head {
  display: flex; align-items: center; gap: 8px; padding: 10px 14px; flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb); font-weight: 600;
}
.adstudio-modal-body { padding: 12px 14px; overflow: auto; display: flex; flex-direction: column; gap: 10px; flex: 1 1 auto; min-height: 0; }
.adstudio-modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 14px; border-top: 1px solid var(--dsw-alias-border-l1, #e5e7eb); flex: none; flex-wrap: wrap; }
.adstudio-input {
  width: 100%; height: 30px; padding: 0 9px; border-radius: 6px; font-size: 12.5px;
  border: 1px solid var(--dsw-alias-border-l1, #d8dee4); background: var(--dsw-alias-bg-base, #fff); color: inherit; outline: none;
  font-family: inherit;
}
.adstudio-input:focus { border-color: var(--dsw-alias-brand-primary, #4176e6); }
.adstudio-text {
  width: 100%; min-height: 110px; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; resize: vertical;
  border: 1px solid var(--dsw-alias-border-l1, #d8dee4); background: var(--dsw-alias-bg-base, #fff); color: inherit; outline: none;
  font-family: inherit;
}
.adstudio-text:focus { border-color: var(--dsw-alias-brand-primary, #4176e6); }
.adstudio-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #6b7280); }
.adstudio-hint { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #6b7280); line-height: 1.6; word-break: break-word; }
.adstudio-pdf-frame { flex: 1 1 auto; width: 100%; border: 0; min-height: 0; background: var(--dsw-alias-bg-layer-1, #f2f3f5); }
.adstudio-drawio-frame { flex: 1 1 auto; width: 100%; border: 0; min-height: 0; background: var(--dsw-alias-bg-layer-1, #f2f3f5); }
.adstudio-insert-drawio { height: 24px; padding: 0 8px; font-size: 12px; }
.adstudio-drawio-tip { font-size: 12px; color: var(--dsw-alias-label-secondary, #666); padding: 8px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb); }
.adstudio-chips { display: flex; gap: 6px; flex-wrap: nowrap; align-items: center; font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); overflow: hidden; }
.adstudio-chip {
  padding: 1px 7px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, #e0e4e8);
  background: var(--dsw-alias-bg-base, #fff); max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  text-decoration: none; color: inherit; flex: none;
}
.adstudio-chip.ok { color: var(--dsw-alias-state-success-primary, #1a7f37); border-color: var(--dsw-alias-state-success-secondary, #bde5c8); background: var(--dsw-alias-state-success-tertiary, rgba(26, 127, 55, .1)); }
.adstudio-chip.bad { color: var(--dsw-alias-state-error-primary, #b42318); border-color: var(--dsw-alias-state-error-secondary, #f3c2bf); background: var(--dsw-alias-state-error-tertiary, rgba(180, 35, 24, .08)); }
.adstudio-files { display: flex; flex-direction: column; gap: 2px; max-height: 210px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 6px; padding: 4px; }
.adstudio-file-item {
  display: flex; align-items: center; gap: 6px; text-align: left; padding: 4px 7px; border: 0; border-radius: 4px;
  background: transparent; color: inherit; cursor: pointer; font-size: 12px; font-family: inherit; overflow: hidden;
}
.adstudio-file-item:hover { background: var(--dsw-alias-bg-layer-2, #f3f4f6); }
.adstudio-file-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adstudio-ai-preview {
  margin: 0; max-height: 220px; min-height: 90px; overflow: auto; padding: 8px 10px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); background: var(--dsw-alias-bg-layer-1, #fafafa);
  font: 12px/1.6 var(--dsw-font-mono, ui-monospace, monospace); white-space: pre-wrap; word-break: break-word;
}
.adstudio-toast {
  position: fixed; right: 16px; bottom: 16px; z-index: 70; max-width: min(420px, calc(100vw - 32px));
  display: flex; align-items: center; gap: 8px; padding: 8px 10px 8px 12px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); background: var(--dsw-alias-bg-layer-1, #fff);
  color: inherit; box-shadow: 0 8px 24px rgba(0,0,0,.16); font-size: 12px; line-height: 1.4;
}
.adstudio-toast .adstudio-toast-text { flex: 1 1 auto; min-width: 0; word-break: break-word; }
.adstudio-toast.ok { border-left: 3px solid var(--dsw-alias-state-success-primary, #1a7f37); }
.adstudio-toast.error { border-left: 3px solid var(--dsw-alias-state-error-primary, #b42318); }
.adstudio-toast.warn { border-left: 3px solid var(--dsw-alias-state-warn-primary, #d29922); }
.adstudio-drag-cover { position: fixed; inset: 0; z-index: 55; cursor: col-resize; }
.adstudio-bar { flex-wrap: wrap; row-gap: 6px; }
.adstudio-actions { flex-wrap: wrap; row-gap: 6px; justify-content: flex-end; }
.adstudio-project {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: 6px;
  border: 1px dashed var(--dsw-alias-border-l2, #c9d1da); background: transparent; color: inherit;
  font-size: 12px; cursor: pointer; font-family: inherit; max-width: 300px; overflow: hidden;
}
.adstudio-project:hover { background: var(--dsw-alias-bg-layer-2, #eceff3); }
.adstudio-project span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adstudio-two { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 12px; min-height: 300px; }
.adstudio-git-row {
  display: flex; gap: 8px; align-items: center; width: 100%; padding: 3px 6px; border-radius: 4px;
  cursor: pointer; text-align: left; background: transparent; border: 0; color: inherit;
  font-size: 12px; font-family: inherit; overflow: hidden;
}
.adstudio-git-row:hover, .adstudio-git-row.active { background: var(--dsw-alias-bg-layer-2, #eceff3); }
.adstudio-git-row .p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adstudio-git-badge {
  display: inline-flex; min-width: 22px; justify-content: center; padding: 1px 4px; border-radius: 4px;
  font-size: 10px; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); color: var(--dsw-alias-label-secondary, #666);
}
.adstudio-pre {
  margin: 0; max-height: 340px; overflow: auto; padding: 8px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); background: var(--dsw-alias-bg-layer-1, #fafafa);
  font: 11px/1.55 var(--dsw-font-mono, ui-monospace, monospace); white-space: pre-wrap; word-break: break-word;
}
.adstudio-dirlist {
  display: flex; flex-direction: column; gap: 2px; max-height: 300px; overflow: auto; padding: 4px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 6px;
}
.adstudio-picker {
  display: flex; gap: 12px; min-height: 386px; width: 100%; box-sizing: border-box;
}
.adstudio-picker-side {
  display: flex; flex-direction: column; gap: 3px; width: 164px; flex: 0 0 auto; box-sizing: border-box;
  padding: 10px 8px; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #fafafa);
}
.adstudio-picker-side-title {
  font-size: 11px; font-weight: 600; letter-spacing: .02em; padding: 3px 8px;
  color: var(--dsw-alias-label-secondary, #6b7280);
}
.adstudio-pickplace {
  display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 8px; border: 0; border-radius: 7px;
  background: transparent; color: inherit; font: inherit; font-size: 12.5px; text-align: left; cursor: pointer;
  white-space: nowrap; overflow: hidden;
}
.adstudio-pickplace:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, #f3f4f6); }
.adstudio-pickplace:disabled { opacity: .45; cursor: default; }
.adstudio-picker-hint { font-size: 11px; line-height: 1.65; color: var(--dsw-alias-label-tertiary, #9ca3af); padding: 2px 8px; }
.adstudio-picker-main { display: flex; flex-direction: column; gap: 9px; flex: 1 1 auto; min-width: 0; }
.adstudio-crumbs {
  display: flex; align-items: center; flex-wrap: wrap; gap: 1px; min-height: 30px; padding: 3px 4px;
  border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, #fafafa);
}
.adstudio-crumb {
  border: 0; background: transparent; color: var(--dsw-alias-brand-primary, #2563eb); font: inherit;
  font-size: 12px; line-height: 20px; padding: 1px 7px; border-radius: 5px; cursor: pointer;
  max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.adstudio-crumb:hover { background: var(--dsw-alias-bg-layer-2, #eef2ff); }
.adstudio-crumbs > .adstudio-crumb:not(:last-child)::after {
  content: '›'; margin-left: 7px; color: var(--dsw-alias-label-tertiary, #c0c4cc); font-size: 12px;
}
.adstudio-picker-path { display: flex; gap: 6px; }
.adstudio-picker-list {
  display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-height: 224px; max-height: 336px;
  overflow: auto; padding: 5px; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #fff);
}
.adstudio-dirrow {
  display: flex; align-items: center; gap: 9px; height: 34px; flex: 0 0 auto;
  padding: 0 6px 0 10px; border-radius: 7px; cursor: pointer; user-select: none;
  border: 1px solid transparent; box-sizing: border-box;
}
.adstudio-dirrow:hover { background: var(--dsw-alias-bg-layer-2, #f3f4f6); }
.adstudio-dirrow.sel {
  background: var(--dsw-alias-bg-layer-2, #eef2ff);
  border-color: var(--dsw-alias-brand-primary-soft, #c7d2fe);
  box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary, #2563eb);
}
.adstudio-dirrow.dim { opacity: .55; }
.adstudio-dirrow-icon { flex: 0 0 auto; width: 18px; text-align: center; font-size: 13px; line-height: 1; }
.adstudio-dirrow-name { flex: 1 1 auto; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adstudio-dirrow-enter {
  flex: 0 0 auto; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #9ca3af);
  font-size: 15px; line-height: 1; cursor: pointer; padding: 0;
}
.adstudio-dirrow:hover .adstudio-dirrow-enter { border-color: var(--dsw-alias-border-l1, #e5e7eb); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-brand-primary, #2563eb); }
.adstudio-file {
  display: flex; align-items: center; gap: 9px; height: 32px; flex: 0 0 auto; padding: 0 10px;
  border-radius: 7px; cursor: pointer; border: 1px solid transparent; box-sizing: border-box;
}
.adstudio-file:hover { background: var(--dsw-alias-bg-layer-2, #f3f4f6); }
.adstudio-picker-split {
  font-size: 11px; color: var(--dsw-alias-label-tertiary, #9ca3af); padding: 7px 8px 3px;
  border-top: 1px solid var(--dsw-alias-border-l1, #f0f0f0); margin-top: 4px; flex: 0 0 auto;
}
.adstudio-picker-foot { display: flex; align-items: center; gap: 8px; min-width: 0; }
.adstudio-picker-selected {
  font-size: 11.5px; color: var(--dsw-alias-label-secondary, #6b7280);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 58%;
}
.adstudio-empty, .adstudio-picker-loading {
  font-size: 12px; color: var(--dsw-alias-label-tertiary, #9ca3af); padding: 22px 10px; text-align: center;
}
.adstudio-picker-error {
  font-size: 12px; color: var(--dsw-alias-state-error-primary, #b42318); background: rgba(180, 35, 24, .06);
  border: 1px solid var(--dsw-alias-state-error-secondary, #f3c2bf); border-radius: 8px; padding: 8px 10px;
}
.adstudio-know {
  font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #666);
}
.adstudio-select {
  height: 32px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1, #d0d7de);
  background: var(--dsw-alias-bg-layer-1, #fff); color: inherit; font-family: inherit; font-size: 12px;
  max-width: 100%; min-width: 0;
}
.adstudio-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1 1 180px; }
.adstudio-inline { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.adstudio-gitbtn { position: relative; }
.adstudio-gitbtn .adstudio-gitcount {
  display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px;
  padding: 0 4px; margin-left: 4px; border-radius: 8px; font-size: 10px; line-height: 1;
  background: var(--dsw-alias-brand-primary, #2563eb); color: #fff;
}
@media (max-width: 780px) {
  .adstudio-body { flex-direction: column; }
  .adstudio-pane.editor { width: 100% !important; flex: 0 0 46% !important; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb); }
  .adstudio-divider { display: none; }
  .adstudio-file { max-width: 120px; }
}
`

    function Icon(props) {
      var size = props && props.size ? props.size : 20
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      },
        h('rect', { x: '3.5', y: '3.5', width: '17', height: '17', rx: '2' }),
        h('path', { d: 'M12 3.5v17' }),
        h('path', { d: 'M6.2 7.5h3.2M6.2 10.5h3.2M6.2 13.5h2.2' }),
        h('path', { d: 'M14.6 7.5h3.2v4.2h-3.2zM14.6 14.2h3.2M14.6 16.4h2.2' }),
      )
    }

    function isAdocPath(value) {
      var lower = String(value || '').toLowerCase()
      return SUFFIXES.some(function (suffix) { return lower.endsWith(suffix) })
    }

    function ensureAdocPath(value) {
      var path = String(value || '').trim()
      if (path === '') return ''
      return isAdocPath(path) ? path : path + '.adoc'
    }

    function enc(value) {
      return encodeURIComponent(String(value || ''))
    }

    function errText(err) {
      return String(err && err.message ? err.message : err)
    }

    function basename(path) {
      var text = String(path || '').replace(/\/+$/, '')
      var index = text.lastIndexOf('/')
      return index >= 0 ? text.slice(index + 1) : text
    }

    function api(path, options) {
      return fetch(API + path, Object.assign({ credentials: 'same-origin' }, options)).then(function (response) {
        return response.json().catch(function () { return {} }).then(function (body) {
          if (!response.ok) {
            var message = body && body.error ? body.error : '请求失败（HTTP ' + response.status + '）'
            var error = new Error(message)
            error.status = response.status
            error.code = body && body.code ? body.code : ''
            throw error
          }
          return body
        })
      })
    }

    function postJson(path, payload) {
      return api(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload || {}),
      })
    }

    function useDebounced(value, delay) {
      var pair = useState(value)
      useEffect(function () {
        var timer = setTimeout(function () { pair[1](value) }, delay)
        return function () { clearTimeout(timer) }
      }, [value, delay])
      return pair[0]
    }

    function Modal(props) {
      var ref = useRef(null)
      useEffect(function () {
        var previous = document.activeElement
        var node = ref.current
        if (node) {
          var first = node.querySelector('input, textarea, button:not([disabled])')
          if (first) first.focus()
          else node.focus()
        }
        var onKey = function (event) {
          if (event.key === 'Escape' && !props.busy) {
            event.stopPropagation()
            props.onClose()
          }
        }
        document.addEventListener('keydown', onKey, true)
        return function () {
          document.removeEventListener('keydown', onKey, true)
          if (previous && previous.focus) {
            try { previous.focus() } catch (e) { /* ignore */ }
          }
        }
      }, [])
      return h('div', {
        className: 'adstudio-modal-mask',
        onMouseDown: function (event) {
          if (event.target === event.currentTarget && !props.busy) props.onClose()
        },
      },
        h('div', {
          className: 'adstudio-modal' + (props.wide ? ' wide' : ''),
          role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title, tabIndex: -1, ref: ref,
        },
          h('div', { className: 'adstudio-modal-head' }, props.title,
            h('span', { className: 'adstudio-spacer' }),
            props.headExtra || null),
          h('div', { className: 'adstudio-modal-body', style: props.bodyStyle }, props.children),
          h('div', { className: 'adstudio-modal-foot' }, props.footer),
        ),
      )
    }

    function Toast(props) {
      var toast = props.toast
      if (!toast) return null
      return h('div', { className: 'adstudio-toast ' + (toast.kind || 'ok'), role: 'status' },
        h('span', { className: 'adstudio-toast-text' }, toast.text),
        toast.actionLabel ? h('button', { className: 'adstudio-btn', style: { height: '22px' }, onClick: function () { props.onAction() } }, toast.actionLabel) : null,
        h('button', { className: 'adstudio-btn', style: { height: '22px', padding: '0 6px' }, title: '关闭', onClick: props.onDismiss, 'aria-label': '关闭提示' }, '×'),
      )
    }

    function Toolbar(props) {
      var s = props.s
      var projectLabel = s.projectRoot ? '项目：' + (s.projectName || s.projectRoot) : '打开项目'
      var gitChanges = s.git && s.git.repo ? (s.git.changes || 0) : 0
      return h('div', { className: 'adstudio-bar' },
        h('div', { className: 'adstudio-title' },
          h('span', { className: 'adstudio-dot' + (s.error ? ' err' : s.rendering ? ' warn' : '') }),
          'AsciiDoc 工作台',
        ),
        h('button', {
          className: 'adstudio-project',
          onClick: props.onProject,
          title: s.projectRoot ? '项目：' + s.projectRoot : '未打开项目，点击打开或新建项目目录',
        },
          h('span', null, projectLabel),
          h('span', { style: { flex: '0 0 auto' } }, '▾'),
        ),
        h('button', {
          className: 'adstudio-btn adstudio-gitbtn',
          onClick: props.onGit,
          title: s.git && !s.git.available ? '系统未安装 git' : 'Git：查看状态、差异、提交',
        }, 'Git',
          s.git && s.git.repo && gitChanges > 0 ? h('span', { className: 'adstudio-gitcount' }, String(gitChanges)) : null,
        ),
        h('div', { className: 'adstudio-file', title: s.filePath || '尚未关联文件' }, s.displayPath || s.filePath || '未保存的文档'),
        s.dirty ? h('span', { className: 'adstudio-dirty', title: '有未保存的修改' }, '●') : null,
        h('div', { className: 'adstudio-spacer' }),
        h('div', { className: 'adstudio-actions' },
          h('button', { className: 'adstudio-btn', onClick: props.onNew, title: '新建文档' }, '新建'),
          h('button', { className: 'adstudio-btn', onClick: props.onOpen, title: '从工作区或项目打开 .adoc' }, '打开'),
          h('button', { className: 'adstudio-btn', onClick: props.onSave, title: '保存到工作区 (Ctrl+S)' }, '保存'),
          h('button', { className: 'adstudio-btn', onClick: props.onSaveAs, title: '保存为新的 .adoc 文件' }, '另存为'),
          h('button', { className: 'adstudio-btn', onClick: props.onAi, title: '根据提示词生成文档' }, 'AI 写作'),
          h('button', { className: 'adstudio-btn primary', onClick: props.onPdf, disabled: s.pdfBusy || !s.source.trim() },
            s.pdfBusy ? h('span', { className: 'adstudio-spin' }) : null,
            s.pdfBusy ? '生成中…' : '生成 PDF'),
          h('button', { className: 'adstudio-btn', onClick: props.onSettings, title: 'Kroki / draw.io 服务等设置' }, '设置'),
        ),
      )
    }

    function Gutter(props) {
      var count = Math.max(1, props.lines)
      var items = []
      for (var i = 1; i <= count; i += 1) items.push(h('div', { key: i }, i))
      return h('div', { className: 'adstudio-gutter', ref: props.gutterRef, 'aria-hidden': 'true' }, items)
    }

    function Editor(props) {
      var s = props.s
      var gutterRef = useRef(null)
      var areaRef = useRef(null)
      var lines = useMemo(function () { return s.source.split('\n').length }, [s.source])

      var syncScroll = function () {
        if (gutterRef.current && areaRef.current) gutterRef.current.scrollTop = areaRef.current.scrollTop
      }

      var reportCursor = function (event) {
        var area = event.currentTarget
        props.onCursor(area.selectionStart, area.selectionEnd)
      }

      var onKeyDown = function (event) {
        if (event.key === 'Tab') {
          event.preventDefault()
          var area = event.target
          var start = area.selectionStart
          var end = area.selectionEnd
          var next = s.source.slice(0, start) + '  ' + s.source.slice(end)
          props.onSource(next)
          requestAnimationFrame(function () {
            area.selectionStart = area.selectionEnd = start + 2
          })
          return
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          props.onSave()
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          props.onRenderNow()
        }
      }

      return h('div', { className: 'adstudio-editor-wrap' },
        h(Gutter, { lines: lines, gutterRef: gutterRef }),
        h('textarea', {
          className: 'adstudio-textarea',
          ref: areaRef,
          value: s.source,
          spellCheck: false,
          wrap: 'off',
          'aria-label': 'AsciiDoc 源码',
          placeholder: '在这里写 AsciiDoc，右侧实时预览…',
          onChange: function (event) { props.onSource(event.target.value) },
          onSelect: reportCursor,
          onKeyUp: reportCursor,
          onClick: reportCursor,
          onScroll: syncScroll,
          onKeyDown: onKeyDown,
        }),
      )
    }

    function Preview(props) {
      var s = props.s
      var srcDoc = s.html || ''
      return h('div', { className: 'adstudio-pane preview', style: { flex: '1 1 auto', width: s.previewWidth + '%' } },
        h('div', { className: 'adstudio-panehead' },
          h('span', null, '预览'),
          h('span', { className: 'adstudio-spacer' }),
          s.rendering ? h('span', { className: 'adstudio-chip' }, h('span', { className: 'adstudio-spin' }), ' 渲染中') : null,
          s.lastRenderMs != null ? h('span', { className: 'adstudio-chip' }, s.lastRenderMs + ' ms') : null,
          s.pdfName ? h('a', {
            className: 'adstudio-chip',
            href: BASE + '/api/pdf/view?name=' + encodeURIComponent(s.pdfName),
            target: '_blank', rel: 'noreferrer',
          }, '最近 PDF') : null,
        ),
        h('div', { className: 'adstudio-previewwrap' },
          srcDoc
            ? h('iframe', { title: 'AsciiDoc 预览', srcDoc: srcDoc, sandbox: 'allow-popups allow-popups-to-escape-sandbox' })
            : h('div', { className: 'adstudio-empty' },
              h('div', null, s.rendering ? '正在渲染…' : '预览区域'),
              h('div', null, '在左侧输入 AsciiDoc 内容即可实时看到排版结果')),
          s.error ? h('div', { className: 'adstudio-render-error' },
            h('div', { className: 'adstudio-render-msg' },
              h('strong', null, '这段源码暂时无法渲染'),
              h('div', null, s.error),
            ),
            h('button', { className: 'adstudio-btn', onClick: props.onRetry }, '重试'),
          ) : null,
        ),
        s.warnings.length > 0 ? h('div', { className: 'adstudio-warn' }, s.warnings.map(function (warning, index) {
          return h('div', { key: index }, '• ' + warning)
        })) : null,
      )
    }

    function StatusBar(props) {
      var s = props.s
      var cursor = useMemo(function () {
        var upTo = s.source.slice(0, s.cursor.start)
        var line = upTo.split('\n').length
        var column = upTo.length - upTo.lastIndexOf('\n')
        return { line: line, column: column }
      }, [s.source, s.cursor])
      var selection = Math.max(0, s.cursor.end - s.cursor.start)
      return h('div', { className: 'adstudio-status' },
        h('span', null, '行 ' + cursor.line + '，列 ' + cursor.column),
        selection > 0 ? h('span', null, '已选 ' + selection + ' 字') : null,
        h('span', null, s.source.length + ' 字符'),
        s.error ? h('span', { className: 'adstudio-err', title: s.error }, s.error) : null,
        h('span', { className: 'adstudio-spacer' }),
        h('span', { className: 'adstudio-chips' },
          h('span', { className: 'adstudio-chip', title: s.projectRoot || s.workspaceRoot }, s.projectRoot ? '项目 ' + s.projectName : '会话工作区'),
          s.git && s.git.available ? h('span', {
            className: 'adstudio-chip' + (s.git.repo ? ' ok' : ''),
            title: s.git.repo ? '分支 ' + s.git.branch + ' · ' + (s.git.changes || 0) + ' 个改动' : (s.git.repo === false ? '尚未初始化 Git 仓库' : ''),
          }, s.git.repo ? 'Git · ' + (s.git.branch || '?') + ((s.git.changes || 0) > 0 ? ' · ' + s.git.changes : '') : 'Git · 未初始化') : null,
          s.filePath && s.autosaveSeconds > 0 ? h('span', { className: 'adstudio-chip', title: '每 ' + s.autosaveSeconds + ' 秒自动保存' }, '自动保存' + (s.autoSavedAt ? ' · ' + s.autoSavedAt : '')) : null,
          h('span', {
            className: 'adstudio-chip' + (s.krokiOk === true ? ' ok' : s.krokiOk === false ? ' bad' : ''),
            title: s.krokiUrl,
          }, 'Kroki · ' + (s.krokiOk === true ? '正常' : s.krokiOk === false ? '失败' : '未测试')),
          h('span', { className: 'adstudio-chip' }, 'Asciidoctor ' + (s.asciidoctor || '?')),
          h('span', { className: 'adstudio-chip' + (s.chromium ? ' ok' : ' bad') }, s.chromium ? 'PDF 就绪' : '缺少 Chromium'),
        ),
      )
    }

    function AiDialog(props) {
      var s = props.s
      var draft = useState('')
      var prompt = draft[0]
      var setPrompt = draft[1]
      var previewRef = useRef(null)
      var presets = [
        '写一份《智能客服工作台》产品需求文档，包含背景、目标、功能列表、架构图（mermaid）、风险与里程碑，中文。',
        '写一份系统设计文档，介绍一个基于 PostgreSQL 的订单服务，包含时序图、部署架构 draw.io 图、接口表和容量估算。',
        '写一份项目周报，列出本周进展、风险、下周计划，使用表格和提示块。',
      ]
      var models = s.models || { loading: false, providers: [], default: null, error: '' }
      var providers = models.providers || []
      var current = s.model || {}
      var providerId = current.provider || (models.default && models.default.provider) || (providers[0] && providers[0].id) || ''
      var provider = null
      for (var i = 0; i < providers.length; i += 1) { if (providers[i].id === providerId) { provider = providers[i]; break } }
      var modelId = current.model || (models.default && models.default.provider === providerId ? models.default.model : '')
      var modelOptions = provider ? provider.models : []
      if (modelId === '' && modelOptions.length > 0) modelId = modelOptions[0].id
      var changeModel = function (nextProvider, nextModel) {
        props.onModelChange({ provider: nextProvider, model: nextModel })
      }
      useEffect(function () {
        var node = previewRef.current
        if (node) node.scrollTop = node.scrollHeight
      }, [s.aiText])
      return h(Modal, {
        title: 'AI 写作',
        busy: s.aiBusy,
        onClose: props.onClose,
        headExtra: h('span', { className: 'adstudio-hint' }, s.aiBusy ? '生成中，可点下方停止' : (s.aiProvider ? s.aiProvider + ' / ' + s.aiModel : '使用默认模型')),
        footer: [
          h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose, disabled: s.aiBusy }, '取消'),
          s.aiBusy ? h('button', { key: 'stop', className: 'adstudio-btn danger', onClick: props.onStop }, '停止生成') : null,
          h('button', {
            key: 'go', className: 'adstudio-btn primary',
            disabled: s.aiBusy || prompt.trim() === '',
            onClick: function () { props.onGenerate(prompt, { provider: providerId, model: modelId }) },
          }, s.aiBusy ? '生成中…' : '生成文档'),
        ],
      },
        h('div', { className: 'adstudio-inline', style: { alignItems: 'flex-end' } },
          h('div', { className: 'adstudio-field' },
            h('div', { className: 'adstudio-label' }, '服务提供方'),
            h('select', {
              className: 'adstudio-select', value: providerId, disabled: s.aiBusy || models.loading,
              onChange: function (event) {
                var nextProvider = event.target.value
                var next = providers.filter(function (item) { return item.id === nextProvider })[0]
                changeModel(nextProvider, next && next.models[0] ? next.models[0].id : '')
              },
            }, providers.length === 0
              ? h('option', { value: '' }, models.loading ? '正在读取模型…' : '没有可用模型')
              : providers.map(function (item) { return h('option', { key: item.id, value: item.id }, item.name || item.id) })),
          ),
          h('div', { className: 'adstudio-field' },
            h('div', { className: 'adstudio-label' }, '模型'),
            h('select', {
              className: 'adstudio-select', value: modelId, disabled: s.aiBusy || !provider || modelOptions.length === 0,
              onChange: function (event) { changeModel(providerId, event.target.value) },
            }, modelOptions.length === 0
              ? h('option', { value: '' }, '默认模型')
              : modelOptions.map(function (item) { return h('option', { key: item.id, value: item.id }, item.name || item.id) })),
          ),
          models.default && models.default.provider && models.default.provider === providerId
            ? h('button', {
              className: 'adstudio-btn', style: { height: '32px' },
              disabled: s.aiBusy,
              title: '使用会话默认模型',
              onClick: function () { changeModel(models.default.provider, models.default.model) },
            }, '用默认模型')
            : null,
        ),
        models.error ? h('div', { className: 'adstudio-hint', style: { color: 'var(--dsw-alias-state-warn-primary, #d29922)' } }, models.error) : null,
        h('div', { className: 'adstudio-label' }, '提示词'),
        h('textarea', {
          className: 'adstudio-text', value: prompt, autoFocus: true,
          placeholder: '例如：写一份 API 网关的设计文档，包含架构图、时序图、部署清单，中文。',
          onChange: function (event) { setPrompt(event.target.value) },
        }),
        h('div', { className: 'adstudio-hint' }, '点击下面的示例快速填入：'),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          presets.map(function (text, index) {
            return h('button', {
              key: index, className: 'adstudio-btn', style: { height: 'auto', padding: '6px 9px', textAlign: 'left', whiteSpace: 'normal' },
              onClick: function () { setPrompt(text) },
            }, text)
          }),
        ),
        s.aiError ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, s.aiError) : null,
        s.aiBusy || s.aiText ? h('div', null,
          h('div', { className: 'adstudio-label', style: { marginBottom: '4px' } }, '生成内容（' + s.aiChars + ' 字）'),
          h('pre', { className: 'adstudio-ai-preview', ref: previewRef }, s.aiText || '正在等待第一个字符…'),
        ) : null,
      )
    }

    function PdfDialog(props) {
      var s = props.s
      var href = BASE + '/api/pdf/view?name=' + encodeURIComponent(s.pdfName || '')
      return h(Modal, {
        title: 'PDF 预览',
        wide: true,
        onClose: props.onClose,
        bodyStyle: { padding: '0', gap: '0' },
        headExtra: h('span', { className: 'adstudio-hint' }, s.pdfName + (s.pdfBytes ? ' · ' + Math.round(s.pdfBytes / 1024) + ' KB' : '')),
        footer: [
          h('a', { key: 'download', className: 'adstudio-btn', href: href, download: s.pdfName }, '下载 PDF'),
          h('a', { key: 'open', className: 'adstudio-btn primary', href: href, target: '_blank', rel: 'noreferrer' }, '在新标签打开'),
          h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose }, '关闭'),
        ],
      },
        h('iframe', { className: 'adstudio-pdf-frame', src: href, title: 'PDF 预览' }),
        s.pdfWarnings && s.pdfWarnings.length > 0 ? h('div', { className: 'adstudio-warn' }, s.pdfWarnings.join('\n')) : null,
      )
    }

    function SettingsDialog(props) {
      var s = props.s
      var draft = useState(s.krokiUrl || 'https://kroki.io')
      var drawioDraft = useState(s.drawioUrl || '')
      var autosaveDraft = useState(typeof s.autosaveSeconds === 'number' ? s.autosaveSeconds : 20)
      var saving = useState(false)
      var testing = useState(false)
      var testResult = useState(null)
      var error = useState('')
      var value = draft[0]
      var setValue = draft[1]
      var drawioValue = drawioDraft[0]
      var setDrawioValue = drawioDraft[1]
      var save = function () {
        saving[1](true)
        error[1]('')
        var autoValue = Number.parseInt(String(autosaveDraft[0]), 10)
        if (!Number.isFinite(autoValue)) autoValue = 20
        autoValue = Math.max(0, Math.min(3600, autoValue))
        postJson('/settings', { krokiUrl: value, drawioUrl: drawioValue, autosaveSeconds: autoValue }).then(function (result) {
          saving[1](false)
          props.onSaved({ krokiUrl: result.krokiUrl, drawioUrl: result.drawioUrl, autosaveSeconds: typeof result.autosaveSeconds === 'number' ? result.autosaveSeconds : autoValue })
        }).catch(function (err) {
          saving[1](false)
          error[1](String(err && err.message ? err.message : err))
        })
      }
      var test = function () {
        testing[1](true)
        testResult[1](null)
        var started = Date.now()
        postJson('/render', { source: '= 连接测试\n\nKroki 与预览服务连接正常。\n\n[source,mermaid]\n----\ngraph TD; A-->B\n----' }).then(function () {
          testing[1](false)
          testResult[1]({ ok: true, text: '连接正常（' + (Date.now() - started) + ' ms）' })
        }).catch(function (err) {
          testing[1](false)
          testResult[1]({ ok: false, text: '连接失败：' + String(err && err.message ? err.message : err) })
        })
      }
      return h(Modal, {
        title: '设置',
        onClose: props.onClose,
        busy: saving[0],
        footer: [
          h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose }, '关闭'),
          h('button', { key: 'test', className: 'adstudio-btn', onClick: test, disabled: testing[0] }, testing[0] ? '测试中…' : '测试 Kroki 连接'),
          h('button', { key: 'save', className: 'adstudio-btn primary', onClick: save, disabled: saving[0] }, saving[0] ? '保存中…' : '保存设置'),
        ],
      },
        h('div', { className: 'adstudio-label' }, 'Kroki 服务地址（用于 Mermaid / PlantUML / Graphviz 等图表）'),
        h('input', {
          className: 'adstudio-input', value: value, spellCheck: false,
          onChange: function (event) { setValue(event.target.value); testResult[1](null) },
          placeholder: 'https://kroki.io 或自建实例 http://10.0.0.5:8000',
        }),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h('button', { className: 'adstudio-btn', onClick: function () { setValue('https://kroki.io'); testResult[1](null) } }, '恢复默认地址'),
          testResult[0] ? h('span', { className: 'adstudio-hint', style: { color: testResult[0].ok ? 'var(--dsw-alias-state-success-primary, #1a7f37)' : 'var(--dsw-alias-state-error-primary, #b42318)' } }, testResult[0].text) : null,
        ),
        h('div', { className: 'adstudio-label', style: { marginTop: '6px' } }, 'draw.io 服务器地址（可选）'),
        h('input', {
          className: 'adstudio-input', value: drawioValue, spellCheck: false,
          onChange: function (event) { setDrawioValue(event.target.value) },
          placeholder: '留空使用内置 viewer；或填自建 drawio 站点，如 https://drawio.example.com',
        }),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h('button', { className: 'adstudio-btn', onClick: function () { setDrawioValue('') } }, '使用内置 viewer'),
          h('span', { className: 'adstudio-hint' }, '参考 wiki.js：从服务器地址加载 /js/viewer-static.min.js 离线渲染；「+ draw.io 图」按钮也用它作为编辑器地址，留空时编辑器用公共 https://embed.diagrams.net。'),
        ),
        h('div', { className: 'adstudio-label', style: { marginTop: '6px' } }, '自动保存'),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h('input', {
            className: 'adstudio-input', type: 'number', min: 0, max: 3600, step: 5,
            value: autosaveDraft[0], style: { maxWidth: '140px' },
            onChange: function (event) { autosaveDraft[1](event.target.value) },
          }),
          h('span', { className: 'adstudio-hint' }, '秒。文件已保存过且有未保存修改时，每隔这么久自动写回一次；0 = 关闭。'),
        ),
        h('div', { className: 'adstudio-hint', style: { marginTop: '4px' } },
          '默认使用公共 Kroki 服务器 https://kroki.io。内网环境可填自建地址，需包含协议与端口。',
          h('br'),
          '模板：',
          h('a', { href: 'https://kroki.io/#support', target: '_blank', rel: 'noreferrer', style: { color: 'var(--dsw-alias-brand-primary, #2563eb)' } }, 'kroki.io'),
          ' · 官方镜像 kroki/kroki-*；draw.io 可自建 jgraph/drawio 容器。',
        ),
        h('div', { className: 'adstudio-hint' },
          'Chromium：' + (s.chromium ? '已找到（PDF 可用）' : '未找到（PDF 不可用）') + '。如未找到，可设置环境变量 DSH_CHROMIUM 指向浏览器可执行文件。',
          h('br'),
          'Asciidoctor ' + (s.asciidoctor || '?') + ' · 工作区 ' + (s.workspaceRoot || '?') + ' · 沙箱 ' + (s.sandboxMode || '?')),
        error[0] ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, error[0]) : null,
      )
    }

    function OpenDialog(props) {
      var draft = useState(props.initialPath || '')
      var rootState = useState(props.projectRoot || '')
      var browsing = useState(false)
      var error = useState('')
      var filesState = useState({ loading: true, files: [] })
      var path = draft[0]
      var root = rootState[0]
      var listRoot = root || props.s.workspaceRoot || ''
      var reload = function () {
        filesState[1]({ loading: true, files: [] })
        api('/files' + (listRoot ? '?root=' + enc(listRoot) : '')).then(function (result) {
          filesState[1]({ loading: false, files: result.files || [] })
        }).catch(function () {
          filesState[1]({ loading: false, files: [] })
        })
      }
      useEffect(function () {
        reload()
      }, [listRoot])
      var open = function (explicit, rootOverride) {
        var target = String(explicit || path || '').trim()
        if (target === '') {
          error[1]('请输入文件路径，或点“浏览目录”选择。')
          return
        }
        error[1]('')
        var payload = { path: target }
        var useRoot = rootOverride || root
        if (useRoot) payload.root = useRoot
        postJson('/open', payload).then(function (result) {
          props.onOpened(result)
        }).catch(function (err) {
          error[1](errText(err))
        })
      }
      if (browsing[0]) {
        return h(Modal, {
          title: '浏览并打开文档',
          wide: true,
          onClose: props.onClose,
          headExtra: h('span', { className: 'adstudio-hint' }, '单击选中目录，双击或点 › 进入；单击 .adoc 文件即可打开'),
        },
          h(DirBrowser, {
            workspaceRoot: props.s.workspaceRoot,
            initialPath: root || '',
            onFile: function (filePath, dir) { open(filePath, dir) },
            onCancel: function () { browsing[1](false) },
            onSelect: function (dir) { browsing[1](false); rootState[1](dir); reload() },
            selectLabel: '使用这个目录作为根',
          }),
          error[0] ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, error[0]) : null,
        )
      }
      return h(Modal, {
        title: '打开文档',
        onClose: props.onClose,
        footer: [
          h('button', { key: 'browse', className: 'adstudio-btn', onClick: function () { browsing[1](true) } }, '浏览目录…'),
          h('button', { key: 'cancel', className: 'adstudio-btn', onClick: props.onClose }, '取消'),
          h('button', { key: 'open', className: 'adstudio-btn primary', onClick: function () { open() } }, '打开'),
        ],
      },
        h('div', { className: 'adstudio-label' }, root ? '项目内路径（相对项目根目录）' : '相对工作区的路径（.adoc / .asciidoc / .ad）'),
        h('input', {
          className: 'adstudio-input', value: path, autoFocus: true, spellCheck: false,
          placeholder: root ? '未命名.adoc' : 'docs/需求文档.adoc',
          onChange: function (event) { draft[1](event.target.value) },
          onKeyDown: function (event) { if (event.key === 'Enter') open() },
        }),
        h('div', { className: 'adstudio-label' }, filesState[0].loading ? '正在扫描…' : (filesState[0].files.length > 0 ? '可打开的 AsciiDoc 文件（点击填入）：' : '没有找到 .adoc 文件，可直接输入路径。')),
        filesState[0].files.length > 0 ? h('div', { className: 'adstudio-files' }, filesState[0].files.map(function (file) {
          return h('button', {
            key: file.path, className: 'adstudio-file-item',
            onClick: function () { draft[1](file.path) },
            onDoubleClick: function () { draft[1](file.path); setTimeout(function () { open(file.path) }, 0) },
            title: file.path,
          }, h('span', null, file.path))
        })) : null,
        h('div', { className: 'adstudio-hint' }, (root ? '项目根目录：' : '工作区：') + (listRoot || '?')),
        error[0] ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, error[0]) : null,
      )
    }

    function SaveAsDialog(props) {
      var draft = useState(props.initialPath || 'docs/未命名.adoc')
      var error = useState('')
      var path = draft[0]
      var submit = function () {
        var target = ensureAdocPath(path)
        if (target === '') {
          error[1]('请输入文件名，例如 docs/需求文档.adoc。')
          return
        }
        props.onSave(target)
      }
      return h(Modal, {
        title: '另存为',
        onClose: props.onClose,
        footer: [
          h('button', { key: 'cancel', className: 'adstudio-btn', onClick: props.onClose }, '取消'),
          h('button', { key: 'save', className: 'adstudio-btn primary', onClick: submit }, '保存'),
        ],
      },
        h('div', { className: 'adstudio-label' }, props.projectRoot ? '保存到项目内的路径（相对项目根目录）' : '保存到工作区内的路径（相对工作区）'),
        h('input', {
          className: 'adstudio-input', value: path, autoFocus: true, spellCheck: false,
          placeholder: 'docs/需求文档.adoc',
          onChange: function (event) { draft[1](event.target.value) },
          onKeyDown: function (event) { if (event.key === 'Enter') submit() },
        }),
        h('div', { className: 'adstudio-hint' }, props.projectRoot ? '项目根目录：' + props.projectRoot : '不需要写扩展名时自动补 .adoc；目录不存在会自动创建。'),
        error[0] ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, error[0]) : null,
      )
    }

    function ConflictDialog(props) {
      var s = props.s
      return h(Modal, {
        title: '文件已被修改',
        onClose: props.onClose,
        footer: [
          h('button', { key: 'reload', className: 'adstudio-btn', onClick: props.onReload }, '重新载入（丢弃本地修改）'),
          h('button', { key: 'saveas', className: 'adstudio-btn', onClick: props.onSaveAs }, '另存为'),
          h('button', { key: 'overwrite', className: 'adstudio-btn danger', onClick: props.onOverwrite }, '覆盖磁盘'),
        ],
      },
        h('div', { className: 'adstudio-hint' }, '文件 ' + s.path + ' 在磁盘上被其他程序改动过，为避免覆盖别人的修改，请选择处理方式。'),
      )
    }


    function DirBrowser(props) {
      var state = useState({ path: props.initialPath || '', data: null, loading: true, error: '', selected: '' })
      var st = state[0]
      var set = state[1]
      var load = function (target) {
        var nextPath = typeof target === 'string' && target !== '' ? target : st.path
        set(function (prev) { return Object.assign({}, prev, { loading: true, error: '', selected: '' }) })
        api('/fs/list' + (nextPath ? '?path=' + enc(nextPath) : '')).then(function (result) {
          set({ path: result.path, data: result, loading: false, error: '', selected: '' })
        }).catch(function (err) {
          set(function (prev) { return Object.assign({}, prev, { loading: false, error: errText(err) }) })
        })
      }
      useEffect(function () { load(props.initialPath || '') }, [])
      var current = st.data ? st.data.path : st.path
      var selected = st.selected || ''
      var crumbs = []
      if (st.data) {
        var absolute = String(st.data.path).charAt(0) === '/'
        if (absolute) crumbs.push({ label: '/', path: '/' })
        var acc = ''
        String(st.data.path).split('/').filter(function (part) { return part !== '' }).forEach(function (part) {
          acc = acc + '/' + part
          crumbs.push({ label: part, path: absolute ? acc : part })
        })
      }
      var dirs = st.data ? st.data.dirs : []
      var files = st.data && props.onFile ? st.data.files : []
      var choose = function () {
        if (props.onSelect) props.onSelect(selected || current)
      }
      return h('div', { className: 'adstudio-picker' },
        h('aside', { className: 'adstudio-picker-side' },
          h('div', { className: 'adstudio-picker-side-title' }, '快捷位置'),
          h('button', { className: 'adstudio-pickplace', disabled: !st.data || !st.data.home, onClick: function () { if (st.data) load(st.data.home) } }, '🏠', h('span', null, '主目录')),
          h('button', { className: 'adstudio-pickplace', disabled: !props.workspaceRoot, onClick: function () { load(props.workspaceRoot || '') } }, '🗂', h('span', null, '会话工作区')),
          h('button', { className: 'adstudio-pickplace', disabled: !st.data || !st.data.parent, onClick: function () { if (st.data && st.data.parent) load(st.data.parent) } }, '⬆', h('span', null, '上一级')),
          h('div', { className: 'adstudio-picker-side-title', style: { marginTop: '8px' } }, '操作提示'),
          h('div', { className: 'adstudio-picker-hint' }, '单击选中目录，双击或点右侧 › 进入。不会自动展开。'),
        ),
        h('section', { className: 'adstudio-picker-main' },
          h('div', { className: 'adstudio-crumbs' }, crumbs.map(function (crumb, index) {
            return h('button', {
              key: String(index) + ':' + crumb.path, className: 'adstudio-crumb', title: crumb.path,
              onClick: function () { load(crumb.path) },
            }, crumb.label)
          })),
          h('div', { className: 'adstudio-picker-path' },
            h('input', {
              className: 'adstudio-input', value: st.path, spellCheck: false, placeholder: '输入绝对路径后回车',
              onChange: function (event) { set(function (prev) { return Object.assign({}, prev, { path: event.target.value }) }) },
              onKeyDown: function (event) { if (event.key === 'Enter') load(st.path) },
            }),
            h('button', { className: 'adstudio-btn', onClick: function () { load(st.path) } }, '前往'),
          ),
          st.error ? h('div', { className: 'adstudio-picker-error' }, st.error) : null,
          h('div', { className: 'adstudio-picker-list' },
            st.loading ? h('div', { className: 'adstudio-picker-loading' }, '正在读取目录…') : null,
            !st.loading && dirs.length === 0 ? h('div', { className: 'adstudio-empty' }, '这个目录下没有子目录') : null,
            st.loading ? null : dirs.map(function (dir) {
              var on = selected === dir.path
              return h('div', {
                key: dir.path, className: 'adstudio-dirrow' + (on ? ' sel' : '') + (dir.hidden ? ' dim' : ''),
                role: 'button', tabIndex: 0, title: dir.path,
                onClick: function () { set(function (prev) { return Object.assign({}, prev, { selected: dir.path }) }) },
                onDoubleClick: function () { load(dir.path) },
                onKeyDown: function (event) {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  if (on) load(dir.path)
                  else set(function (prev) { return Object.assign({}, prev, { selected: dir.path }) })
                },
              },
                h('span', { className: 'adstudio-dirrow-icon' }, '📁'),
                h('span', { className: 'adstudio-dirrow-name' }, dir.name),
                h('button', { className: 'adstudio-dirrow-enter', title: '进入这个目录', onClick: function (event) { event.stopPropagation(); load(dir.path) } }, '›'),
              )
            }),
            files.length > 0 ? h('div', { className: 'adstudio-picker-split' }, '文档') : null,
            files.map(function (file) {
              return h('div', {
                key: file.path, className: 'adstudio-file', title: file.path, role: 'button', tabIndex: 0,
                onClick: function () { props.onFile(file.path, st.data.path) },
                onKeyDown: function (event) { if (event.key === 'Enter') props.onFile(file.path, st.data.path) },
              },
                h('span', { className: 'adstudio-dirrow-icon' }, '📄'),
                h('span', { className: 'adstudio-dirrow-name' }, file.name),
              )
            }),
          ),
          h('div', { className: 'adstudio-picker-foot' },
            h('span', { className: 'adstudio-picker-selected', title: selected || current }, '已选：' + (selected || current || '—')),
            h('span', { className: 'adstudio-spacer' }),
            h('button', { className: 'adstudio-btn', onClick: function () { if (props.onCancel) props.onCancel() } }, '取消'),
            h('button', { className: 'adstudio-btn primary', onClick: choose }, props.selectLabel || '选择此目录'),
          ),
        ),
      )
    }

    function ProjectModal(props) {
      var stage = useState('browse')
      var parent = useState('')
      var name = useState('新项目')
      var error = useState('')
      var busy = useState(false)
      if (props.mode !== 'new') {
        return h(Modal, {
          title: '打开项目',
          wide: true,
          onClose: props.onClose,
          headExtra: h('span', { className: 'adstudio-hint' }, '选择任意系统目录作为项目根目录'),
        },
          h(DirBrowser, {
            workspaceRoot: props.workspaceRoot,
            selectLabel: '打开这个目录',
            onCancel: props.onClose,
            onSelect: function (root) { props.onOpenProject(root) },
          }),
        )
      }
      if (stage[0] === 'browse') {
        return h(Modal, {
          title: '新建项目：先选择父目录',
          wide: true,
          onClose: props.onClose,
          headExtra: h('span', { className: 'adstudio-hint' }, '项目会作为这个目录下的新文件夹创建'),
        },
          h(DirBrowser, {
            workspaceRoot: props.workspaceRoot,
            selectLabel: '使用这个父目录',
            onCancel: props.onClose,
            onSelect: function (root) { parent[1](root); stage[1]('name') },
          }),
        )
      }
      var submit = function () {
        var value = name[0].trim()
        if (value === '') { error[1]('请输入项目名。'); return }
        busy[1](true)
        error[1]('')
        props.onCreateProject(parent[0], value).then(function () {
          busy[1](false)
        }).catch(function (err) {
          busy[1](false)
          error[1](errText(err))
        })
      }
      return h(Modal, {
        title: '新建项目',
        onClose: props.onClose,
        busy: busy[0],
        footer: [
          h('button', { key: 'back', className: 'adstudio-btn', onClick: function () { stage[1]('browse') } }, '重新选父目录'),
          h('button', { key: 'cancel', className: 'adstudio-btn', onClick: props.onClose }, '取消'),
          h('button', { key: 'go', className: 'adstudio-btn primary', onClick: submit, disabled: busy[0] }, busy[0] ? '创建中…' : '创建项目'),
        ],
      },
        h('div', { className: 'adstudio-label' }, '父目录'),
        h('div', { className: 'adstudio-know' }, parent[0] || '（未选择）'),
        h('div', { className: 'adstudio-label' }, '项目名'),
        h('input', {
          className: 'adstudio-input', value: name[0], autoFocus: true, spellCheck: false,
          onChange: function (event) { name[1](event.target.value) },
          onKeyDown: function (event) { if (event.key === 'Enter') submit() },
        }),
        h('div', { className: 'adstudio-hint' }, '会在父目录下创建同名文件夹，并生成一个「未命名.adoc」开头文件。'),
        error[0] ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, error[0]) : null,
      )
    }

    function ProjectMenuDialog(props) {
      var s = props.s
      return h(Modal, {
        title: '项目',
        onClose: props.onClose,
        footer: [h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose }, '关闭')],
      },
        h('div', { className: 'adstudio-label' }, '当前项目'),
        h('div', { className: 'adstudio-know' }, s.projectRoot ? s.projectRoot : '未打开项目，正在使用会话工作区：' + (s.workspaceRoot || '?')),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button', { className: 'adstudio-btn primary', onClick: props.onOpenProject }, '打开项目目录…'),
          h('button', { className: 'adstudio-btn', onClick: props.onNewProject }, '新建项目…'),
          s.projectRoot ? h('button', { className: 'adstudio-btn danger', onClick: props.onCloseProject }, '关闭项目') : null,
        ),
        s.recent && s.recent.length > 0 ? h('div', null,
          h('div', { className: 'adstudio-label' }, '最近打开的项目'),
          h('div', { className: 'adstudio-files' }, s.recent.map(function (path) {
            return h('button', {
              key: path, className: 'adstudio-file-item', title: path,
              onClick: function () { props.onOpenRecent(path) },
            }, h('span', null, path))
          })),
        ) : null,
        h('div', { className: 'adstudio-hint' }, '项目根目录用于打开/保存文件和解析相对图片路径；未打开项目时使用 DSH 会话工作区。'),
      )
    }

    function GitDialog(props) {
      var root = props.root || props.workspaceRoot
      var state = useState({ loading: true, data: null, error: '' })
      var st = state[0]
      var set = state[1]
      var diffState = useState(null)
      var msgState = useState('')
      var busyState = useState('')
      var logState = useState(null)
      var load = function () {
        if (!root) { set({ loading: false, data: null, error: '没有可用的项目目录。' }); return }
        set(function (prev) { return Object.assign({}, prev, { loading: true, error: '' }) })
        api('/git/status?root=' + enc(root)).then(function (data) {
          set({ loading: false, data: data, error: '' })
          if (data.repo) {
            api('/git/log?root=' + enc(root)).then(function (result) {
              logState[1](result.commits || [])
            }).catch(function () { logState[1]([]) })
          }
        }).catch(function (err) {
          set({ loading: false, data: null, error: errText(err) })
        })
      }
      useEffect(load, [root])
      var act = function (label, run) {
        busyState[1](label)
        run().then(function () { busyState[1](''); load(); props.onChanged && props.onChanged() })
          .catch(function (err) { busyState[1](''); props.onToast && props.onToast(errText(err), 'error') })
      }
      var data = st.data
      var changes = (data && data.changes) || []
      var repo = Boolean(data && data.repo)
      return h(Modal, {
        title: 'Git',
        wide: true,
        onClose: props.onClose,
        headExtra: h('span', { className: 'adstudio-hint' }, root),
        footer: [
          h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose }, '关闭'),
          h('button', { key: 'refresh', className: 'adstudio-btn', onClick: load, disabled: st.loading }, st.loading ? '刷新中…' : '刷新'),
          !repo && data && data.available ? h('button', { key: 'init', className: 'adstudio-btn', onClick: function () { act('init', function () { return postJson('/git/init', { root: root }) }) }, disabled: busyState[0] !== '' }, '初始化 Git 仓库') : null,
          repo ? h('button', { key: 'stage', className: 'adstudio-btn', onClick: function () { act('stage', function () { return postJson('/git/stage', { root: root, paths: [] }) }) }, disabled: busyState[0] !== '' || changes.length === 0 }, '暂存全部') : null,
        ],
      },
        st.error ? h('div', { className: 'adstudio-warn', style: { border: '1px solid var(--dsw-alias-state-error-secondary, #f3c2bf)', borderRadius: '6px' } }, st.error) : null,
        !data && st.loading ? h('div', { className: 'adstudio-know' }, '正在读取 Git 状态…') : null,
        data && !data.available ? h('div', { className: 'adstudio-know' }, '系统里没有找到 git，请先安装 git。') : null,
        data && data.available && !data.repo ? h('div', { className: 'adstudio-know' }, '这个目录还不是 Git 仓库，可以点“初始化 Git 仓库”。') : null,
        repo ? h('div', null,
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { className: 'adstudio-chip ok' }, '分支 ' + (data.branch || '?')),
            data.upstream ? h('span', { className: 'adstudio-chip' }, data.upstream) : null,
            data.ahead ? h('span', { className: 'adstudio-chip' }, '领先 ' + data.ahead) : null,
            data.behind ? h('span', { className: 'adstudio-chip' }, '落后 ' + data.behind) : null,
            h('span', { className: 'adstudio-chip' }, changes.length + ' 个改动'),
          ),
          h('div', { className: 'adstudio-two' },
            h('div', null,
              h('div', { className: 'adstudio-label' }, '改动文件（点击查看差异）'),
              changes.length === 0
                ? h('div', { className: 'adstudio-know' }, '工作区干净，没有未提交的改动。')
                : h('div', { className: 'adstudio-files', style: { maxHeight: '300px' } }, changes.map(function (change) {
                  return h('button', {
                    key: change.path, className: 'adstudio-git-row' + (diffState[0] && diffState[0].path === change.path ? ' active' : ''),
                    title: change.path,
                    onClick: function () {
                      api('/git/diff?root=' + enc(root) + '&path=' + enc(change.path)).then(function (result) {
                        diffState[1]({ path: change.path, text: result.text || '（无差异）' })
                      }).catch(function (err) { props.onToast && props.onToast(errText(err), 'error') })
                    },
                  },
                    h('span', { className: 'adstudio-git-badge' }, change.status),
                    h('span', { className: 'p' }, change.path),
                  )
                })),
            ),
            h('div', null,
              diffState[0]
                ? h('div', null,
                  h('div', { className: 'adstudio-label' }, '差异：' + diffState[0].path),
                  h('pre', { className: 'adstudio-pre' }, diffState[0].text || '（新增文件暂无差异，可在左侧查看文件）'),
                )
                : h('div', null,
                  h('div', { className: 'adstudio-label' }, '最近提交'),
                  logState[0] && logState[0].length > 0
                    ? h('div', { className: 'adstudio-files', style: { maxHeight: '300px' } }, logState[0].map(function (commit) {
                      return h('div', { key: commit.hash, className: 'adstudio-file-item', style: { cursor: 'default' } },
                        h('span', { style: { fontFamily: 'var(--dsw-font-mono, monospace)', fontSize: '11px' } }, commit.hash),
                        h('span', { style: { color: 'var(--dsw-alias-label-secondary, #666)', fontSize: '11px' } }, commit.date),
                        h('span', null, commit.subject),
                      )
                    }))
                    : h('div', { className: 'adstudio-know' }, '还没有提交记录。'),
                ),
            ),
          ),
          h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
            h('input', {
              className: 'adstudio-input', value: msgState[0], placeholder: '提交信息，例如：更新需求文档',
              onChange: function (event) { msgState[1](event.target.value) },
              onKeyDown: function (event) { if (event.key === 'Enter' && msgState[0].trim() !== '') act('commit', function () { return postJson('/git/commit', { root: root, message: msgState[0] }) }) },
            }),
            h('button', {
              className: 'adstudio-btn primary',
              disabled: busyState[0] !== '' || msgState[0].trim() === '',
              onClick: function () {
                act('commit', function () {
                  return postJson('/git/commit', { root: root, message: msgState[0] }).then(function (result) {
                    msgState[1]('')
                    props.onToast && props.onToast('已提交', 'ok')
                    return result
                  })
                })
              },
            }, busyState[0] === 'commit' ? '提交中…' : '暂存全部并提交'),
          ),
        ) : null,
      )
    }

    var DRAWIO_EDITOR_DEFAULT = 'https://embed.diagrams.net'
    var DRAWIO_BLANK_XML = '<mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1100" pageHeight="850" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>'

    /** Turn a configured draw.io server (viewer or site root) into an editor base URL. */
    function drawioEditorBase(server) {
      var value = typeof server === 'string' ? server.trim() : ''
      if (!value) return DRAWIO_EDITOR_DEFAULT
      var base = value.replace(/\/+$/, '')
      base = base.replace(/\/js\/viewer-static(\.min)?\.js$/i, '')
      base = base.replace(/\/js\/viewer[^/]*\.js$/i, '')
      return base || DRAWIO_EDITOR_DEFAULT
    }

    function DrawioDialog(props) {
      var base = drawioEditorBase(props.server)
      var url = base + (base.indexOf('?') === -1 ? '?' : '&') + 'embed=1&proto=json&spin=1&saveAndExit=1&ui=min&lang=zh&libraries=1&p=0'
      var frameRef = useRef(null)
      var readyState = useState(false)
      var tipState = useState('正在连接 draw.io 服务器…')
      var ready = readyState[0]
      var tip = tipState[0]
      var post = function (message) {
        var frame = frameRef.current
        if (!frame || !frame.contentWindow) return
        try { frame.contentWindow.postMessage(JSON.stringify(message), '*') } catch (e) { /* ignore */ }
      }
      useEffect(function () {
        var done = false
        var onMessage = function (event) {
          var frame = frameRef.current
          if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return
          var payload = event.data
          if (typeof payload === 'string') {
            try { payload = JSON.parse(payload) } catch (e) { return }
          }
          if (!payload || typeof payload.event !== 'string') return
          if (payload.event === 'init') {
            done = true
            readyState[1](true)
            tipState[1]('')
            post({ action: 'load', autosave: 1, xml: '' })
          } else if (payload.event === 'save') {
            var xml = payload.xml || (payload.data && payload.data.xml) || ''
            done = true
            if (xml) props.onInsert(xml)
            else props.onClose()
          } else if (payload.event === 'exit') {
            done = true
            props.onClose()
          }
        }
        window.addEventListener('message', onMessage)
        var timer = setTimeout(function () {
          if (!done) tipState[1]('连接超时：这个 draw.io 服务器没有响应嵌入协议。可以点"在新窗口打开"，画好后把 XML 复制到 [drawio] 块里。')
        }, 9000)
        return function () {
          window.removeEventListener('message', onMessage)
          clearTimeout(timer)
        }
      }, [])
      return h(Modal, {
        title: '插入 draw.io 图',
        wide: true,
        onClose: props.onClose,
        bodyStyle: { padding: '0', gap: '0' },
        headExtra: h('span', { className: 'adstudio-hint', title: 'draw.io 服务器' }, base),
        footer: [
          h('a', {
            key: 'window',
            className: 'adstudio-btn',
            href: base + '/?ui=min&lang=zh',
            target: '_blank',
            rel: 'noreferrer',
            title: '在 draw.io 新窗口里画图，然后导出 XML 粘贴进 [drawio] 块',
          }, '在新窗口打开'),
          h('button', {
            key: 'blank',
            className: 'adstudio-btn',
            onClick: function () { props.onInsert(DRAWIO_BLANK_XML) },
            title: '不打开编辑器，直接插入一个空白 draw.io 图块（可在源码里手写形状）',
          }, '插入空白图'),
          h('button', { key: 'close', className: 'adstudio-btn', onClick: props.onClose }, '关闭'),
        ],
      },
        tip ? h('div', { className: 'adstudio-drawio-tip' }, tip) : null,
        h('iframe', { ref: frameRef, className: 'adstudio-drawio-frame', src: url, title: 'draw.io 编辑器' }),
      )
    }

    function Icons(props) {
      return h('span', { style: { display: 'inline-flex' } }, h(Icon, { size: props.size || 18 }))
    }

    function Studio() {
      var initial = useMemo(function () {
        try {
          var raw = localStorage.getItem(STORAGE_KEY)
          if (raw) {
            var parsed = JSON.parse(raw)
            if (parsed && typeof parsed.source === 'string') return parsed
          }
        } catch (e) { /* ignore */ }
        return null
      }, [])

      var docState = useState({
        source: initial && typeof initial.source === 'string' ? initial.source : SAMPLE,
        filePath: initial && typeof initial.filePath === 'string' ? initial.filePath : '',
        root: initial && typeof initial.root === 'string' ? initial.root : '',
        version: initial && initial.version ? initial.version : null,
      })
      var doc = docState[0]
      var setDoc = docState[1]

      var projectState = useState(function () {
        try {
          var raw = localStorage.getItem('adstudio:project:v1')
          if (raw) {
            var parsed = JSON.parse(raw)
            if (parsed && typeof parsed.root === 'string') {
              return {
                root: parsed.root,
                name: parsed.name || '',
                recent: Array.isArray(parsed.recent) ? parsed.recent.filter(function (item) { return typeof item === 'string' }) : [],
              }
            }
          }
        } catch (e) { /* ignore */ }
        return { root: '', name: '', recent: [] }
      })
      var project = projectState[0]
      var setProject = projectState[1]

      var modelsState = useState({ loaded: false, loading: false, providers: [], default: null, error: '' })
      var models = modelsState[0]
      var setModels = modelsState[1]

      var modelChoiceState = useState(function () {
        try {
          var raw = localStorage.getItem('adstudio:model:v1')
          if (raw) {
            var parsed = JSON.parse(raw)
            if (parsed && typeof parsed.provider === 'string' && typeof parsed.model === 'string') return { provider: parsed.provider, model: parsed.model }
          }
        } catch (e) { /* ignore */ }
        return { provider: '', model: '' }
      })
      var modelChoice = modelChoiceState[0]
      var setModelChoice = modelChoiceState[1]

      var gitState = useState({ available: false, repo: false, branch: '', changes: 0 })
      var git = gitState[0]
      var setGit = gitState[1]

      var renderState = useState({ html: '', warnings: [], lastRenderMs: null, rendering: false, error: '', pdfName: '', pdfBytes: 0, krokiOk: null })
      var render = renderState[0]
      var setRender = renderState[1]

      var engineState = useState({ asciidoctor: '', krokiUrl: 'https://kroki.io', drawioUrl: '', autosaveSeconds: 20, chromium: null, workspaceRoot: '', sandboxMode: '', node: '', homeDir: '', git: false })
      var engine = engineState[0]
      var setEngine = engineState[1]

      var uiState = useState({
        aiOpen: false, aiBusy: false, aiChars: 0, aiText: '', aiError: '', aiProvider: '', aiModel: '',
        pdfOpen: false, pdfBusy: false, settingsOpen: false, openOpen: false, saveAsOpen: false,
        projectMenu: false, projectModal: '', gitOpen: false,
        widthPct: 48, cursor: { start: 0, end: 0 }, dragging: false, drawioOpen: false,
      })
      var ui = uiState[0]
      var setUi = uiState[1]

      var pdfState = useState({ url: '', name: '', bytes: 0, warnings: [] })
      var pdf = pdfState[0]
      var setPdf = pdfState[1]

      var toastState = useState(null)
      var toast = toastState[0]
      var setToast = toastState[1]

      var baselineState = useState(initial && typeof initial.source === 'string' ? initial.source : SAMPLE)
      var baseline = baselineState[0]
      var setBaseline = baselineState[1]

      var conflictState = useState(null)
      var conflict = conflictState[0]
      var setConflict = conflictState[1]

      var seq = useRef(0)
      var abort = useRef(null)
      var aiAbort = useRef(null)
      var mounted = useRef(true)
      var debouncedSource = useDebounced(doc.source, 650)
      var dirty = doc.source !== baseline

      useEffect(function () {
        mounted.current = true
        var previousTitle = document.title
        document.title = 'AsciiDoc 工作台'
        return function () {
          mounted.current = false
          if (abort.current) abort.current.abort()
          if (aiAbort.current) aiAbort.current.abort()
          document.title = previousTitle
        }
      }, [])

      useEffect(function () {
        var onBeforeUnload = function (event) {
          if (!dirty) return
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return function () { window.removeEventListener('beforeunload', onBeforeUnload) }
      }, [dirty])

      useEffect(function () {
        api('/state').then(function (info) {
          setEngine({
            asciidoctor: info.asciidoctor || '',
            krokiUrl: info.krokiUrl || 'https://kroki.io',
            drawioUrl: info.drawioUrl || '',
            autosaveSeconds: typeof info.autosaveSeconds === 'number' ? info.autosaveSeconds : 20,
            chromium: info.chromium || null,
            workspaceRoot: info.workspaceRoot || '',
            sandboxMode: info.sandboxMode || '',
            node: info.node || '',
            homeDir: info.homeDir || '',
            git: Boolean(info.git),
          })
          fetch(BASE + '/models', { credentials: 'same-origin' }).then(function (res) {
            if (res.status === 404) {
              showToast('宿主插件还是旧版本：项目、Git、模型选择等新接口会返回 404。请重启 dsh web 进程后再刷新页面。', 'warn', null, null, 12000)
            }
          }).catch(function () { /* probe only */ })
        }).catch(function () { /* status bar shows fallbacks */ })
      }, [])

      var refreshGit = useCallback(function (rootOverride) {
        var target = rootOverride || project.root || doc.root
        if (!target) {
          setGit({ available: false, repo: false, branch: '', changes: 0 })
          return
        }
        api('/git/status?root=' + enc(target)).then(function (result) {
          if (mounted.current) setGit({
            available: Boolean(result.available),
            repo: Boolean(result.repo),
            branch: result.branch || '',
            changes: Array.isArray(result.changes) ? result.changes.length : 0,
          })
        }).catch(function () { /* git optional */ })
      }, [project.root, doc.root])

      useEffect(function () {
        if (!mounted.current) return
        refreshGit()
        var timer = setInterval(refreshGit, 30000)
        return function () { clearInterval(timer) }
      }, [refreshGit])

      var loadModels = useCallback(function () {
        setModels(function (prev) { return Object.assign({}, prev, { loading: true }) })
        api('/models').then(function (result) {
          if (!mounted.current) return
          setModels({ loaded: true, loading: false, providers: result.providers || [], default: result.default || null, error: result.error || '' })
        }).catch(function (err) {
          if (!mounted.current) return
          setModels({ loaded: true, loading: false, providers: [], default: null, error: errText(err) })
        })
      }, [])

      var showToast = useCallback(function (text, kind, actionLabel, onAction, ttl) {
        setToast({ id: Date.now() + Math.random(), text: text, kind: kind || 'ok', actionLabel: actionLabel || '', onAction: onAction || null })
        setTimeout(function () {
          if (mounted.current) setToast(function (prev) { return prev && prev.text === text ? null : prev })
        }, ttl || (kind === 'error' ? 8000 : 3200))
      }, [])

      var requestRender = useCallback(function (text) {
        seq.current += 1
        var mine = seq.current
        if (abort.current) abort.current.abort()
        var controller = new AbortController()
        abort.current = controller
        var timedOut = false
        var timer = setTimeout(function () {
          timedOut = true
          controller.abort()
        }, RENDER_TIMEOUT_MS)
        var started = Date.now()
        setRender(function (prev) { return Object.assign({}, prev, { rendering: true, error: '' }) })
        var body = { source: text, drawio: true }
        if (doc.root) body.root = doc.root
        fetch(API + '/render', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        }).then(function (response) {
          return response.json().then(function (body) {
            if (!response.ok) throw new Error(body && body.error ? body.error : '渲染失败（HTTP ' + response.status + '）')
            return body
          })
        }).then(function (body) {
          clearTimeout(timer)
          if (!mounted.current || mine !== seq.current) return
          var krokiFailed = (body.warnings || []).some(function (warning) { return String(warning).indexOf('Kroki') >= 0 })
          setRender(function (prev) {
            return Object.assign({}, prev, {
              html: body.html || '',
              warnings: body.warnings || [],
              lastRenderMs: Date.now() - started,
              rendering: false,
              error: '',
              krokiOk: krokiFailed ? false : true,
            })
          })
        }).catch(function (err) {
          clearTimeout(timer)
          if (!mounted.current || mine !== seq.current) return
          if (err && err.name === 'AbortError' && !timedOut) return
          setRender(function (prev) {
            return Object.assign({}, prev, {
              rendering: false,
              error: timedOut ? '渲染超时（20 秒），请检查 Kroki 服务器是否可达。' : String(err && err.message ? err.message : err),
              krokiOk: false,
            })
          })
        })
      }, [doc.root])

      useEffect(function () {
        if (doc.source.trim() === '') {
          seq.current += 1
          if (abort.current) abort.current.abort()
          setRender(function (prev) { return Object.assign({}, prev, { html: '', warnings: [], rendering: false, error: '' }) })
          return
        }
        requestRender(debouncedSource)
      }, [debouncedSource])

      useEffect(function () {
        var timer = setTimeout(function () {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ source: doc.source, filePath: doc.filePath, root: doc.root, version: doc.version }))
          } catch (e) { /* quota */ }
        }, 800)
        return function () { clearTimeout(timer) }
      }, [doc.source, doc.filePath, doc.root, doc.version])

      var setSource = useCallback(function (text) {
        setDoc(function (prev) { return Object.assign({}, prev, { source: text }) })
      }, [])

      var reportCursor = useCallback(function (start, end) {
        setUi(function (prev) {
          if (prev.cursor.start === start && prev.cursor.end === end) return prev
          return Object.assign({}, prev, { cursor: { start: start, end: end } })
        })
      }, [])

      var insertDrawioBlock = useCallback(function (xml) {
        var raw = typeof xml === 'string' && xml.trim() !== '' ? xml.trim() : DRAWIO_BLANK_XML
        if (!/mxGraphModel|mxfile/.test(raw)) {
          showToast('draw.io 没有返回图形数据，已取消插入', 'error')
          return
        }
        var pretty = raw.replace(/>\s*</g, '><').replace(/></g, '>\n<')
        var cursor = ui.cursor
        var prefix = doc.source.slice(0, cursor.start)
        var suffix = doc.source.slice(cursor.end)
        if (prefix !== '' && !/\n$/.test(prefix)) prefix += '\n'
        if (suffix !== '' && !/^\n/.test(suffix)) suffix = '\n' + suffix
        var block = '[drawio]\n----\n' + pretty + '\n----\n'
        var next = prefix + block + suffix
        var pos = prefix.length + block.length
        setSource(next)
        setUi(function (prev) { return Object.assign({}, prev, { cursor: { start: pos, end: pos }, drawioOpen: false }) })
        showToast('已插入 draw.io 图，预览会自动刷新', 'ok')
      }, [doc.source, ui.cursor, setSource, showToast])

      var openFile = function (file) {
        var root = file.root || doc.root || project.root || ''
        var next = { source: file.content, filePath: file.path, root: root, version: file.mtimeMs ? String(file.mtimeMs) : null }
        setDoc(next)
        setBaseline(file.content)
        setUi(function (prev) { return Object.assign({}, prev, { openOpen: false, saveAsOpen: false }) })
        var label = root && file.path.indexOf(root) === 0 ? file.path.slice(root.length).replace(/^\/+/, '') : file.path
        showToast('已打开 ' + label, 'ok')
      }

      var applyProject = function (root) {
        if (!root) return
        var name = basename(root) || root
        var next = {
          root: root,
          name: name,
          recent: [root].concat(project.recent.filter(function (item) { return item !== root })).slice(0, 8),
        }
        setProject(next)
        try { localStorage.setItem('adstudio:project:v1', JSON.stringify(next)) } catch (e) { /* ignore */ }
        setDoc(function (prev) { return Object.assign({}, prev, { root: root }) })
        setUi(function (prev) { return Object.assign({}, prev, { projectMenu: false, projectModal: '' }) })
        refreshGit(root)
        showToast('已打开项目 ' + name, 'ok')
        // 打开项目后自动载入一个文档：优先 README / 未命名，其次任意 .adoc，
        // 让编辑器内容与项目根目录保持一致（保存时直接写进项目）。
        api('/files?root=' + enc(root)).then(function (result) {
          if (!mounted.current) return
          var files = result.files || []
          if (files.length === 0) return
          var preferred = files.filter(function (file) {
            return /^(README|未命名|main|index)\.adoc$/i.test(basename(file.path))
          })[0] || files[0]
          return postJson('/open', { path: preferred.path, root: root }).then(openFile)
        }).catch(function () { /* 文件列表失败时保留当前文档 */ })
      }

      var closeProject = function () {
        if (dirty && !window.confirm('当前文档有未保存的修改，关闭项目后仍会保留在编辑器里。继续？')) return
        var previousRoot = project.root
        var next = { root: '', name: '', recent: project.recent }
        setProject(next)
        try { localStorage.setItem('adstudio:project:v1', JSON.stringify(next)) } catch (e) { /* ignore */ }
        setDoc(function (prev) {
          var path = prev.filePath
          if (previousRoot && path.indexOf(previousRoot) === 0) path = ''
          return Object.assign({}, prev, { root: '', filePath: path })
        })
        setUi(function (prev) { return Object.assign({}, prev, { projectMenu: false }) })
        showToast('已关闭项目，回到会话工作区', 'ok')
      }

      var createProject = function (parent, name) {
        return postJson('/project/new', { parent: parent, name: name }).then(function (result) {
          if (!mounted.current) return
          applyProject(result.root)
          setDoc({ source: result.content || '', filePath: result.path || '', root: result.root, version: null })
          setBaseline(result.content || '')
          showToast('已创建项目 ' + result.name, 'ok')
        })
      }

      var saveTo = useCallback(function (path, options) {
        var force = options && options.force
        var payload = {
          path: path,
          content: doc.source,
          expectedVersion: force ? null : doc.version,
        }
        if (doc.root) payload.root = doc.root
        postJson('/save', payload).then(function (result) {
          if (!mounted.current) return
          setDoc(function (prev) {
            return Object.assign({}, prev, {
              filePath: result.path || path,
              root: result.root || prev.root,
              version: result.version ? String(result.version) : null,
            })
          })
          setBaseline(doc.source)
          setUi(function (prev) { return Object.assign({}, prev, { saveAsOpen: false }) })
          setConflict(null)
          refreshGit()
          showToast('已保存 ' + (result.path || path), 'ok')
        }).catch(function (err) {
          if (!mounted.current) return
          if (err && err.code === 'FS_STALE_VERSION') {
            setConflict({ path: path, content: doc.source })
            return
          }
          showToast('保存失败：' + String(err && err.message ? err.message : err), 'error')
        })
      }, [doc.source, doc.root, doc.version, showToast, refreshGit])

      var saveFile = useCallback(function () {
        if (!doc.filePath) {
          setUi(function (prev) { return Object.assign({}, prev, { saveAsOpen: true }) })
          return
        }
        saveTo(doc.filePath)
      }, [doc.filePath, saveTo])

      var autoRef = useRef({ saving: false })
      var autoSavedState = useState(0)
      var autoSavedAt = autoSavedState[0]
      var setAutoSavedAt = autoSavedState[1]
      autoRef.current = {
        filePath: doc.filePath, root: doc.root, source: doc.source, version: doc.version,
        dirty: dirty, conflict: conflict, saving: autoRef.current ? Boolean(autoRef.current.saving) : false,
      }

      useEffect(function () {
        var seconds = Number(engine.autosaveSeconds)
        if (!(seconds > 0)) return undefined
        var timer = setInterval(function () {
          var cur = autoRef.current
          if (!mounted.current || !cur || !cur.filePath || !cur.dirty || cur.conflict || cur.saving) return
          var snapshot = cur.source
          var payload = { path: cur.filePath, content: snapshot, expectedVersion: cur.version || null }
          if (cur.root) payload.root = cur.root
          cur.saving = true
          postJson('/save', payload).then(function (result) {
            if (!mounted.current) return
            autoRef.current.saving = false
            setDoc(function (prev) {
              return Object.assign({}, prev, {
                filePath: result.path || prev.filePath,
                root: result.root || prev.root,
                version: result.version ? String(result.version) : null,
              })
            })
            setBaseline(snapshot)
            setAutoSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
            refreshGit()
          }).catch(function (err) {
            if (autoRef.current) autoRef.current.saving = false
            if (!mounted.current) return
            if (err && err.code === 'FS_STALE_VERSION') {
              setConflict({ path: payload.path, content: snapshot })
            }
          })
        }, Math.max(2, seconds) * 1000)
        return function () { clearInterval(timer) }
      }, [engine.autosaveSeconds, refreshGit, doc.filePath])

      var generatePdf = function () {
        setUi(function (prev) { return Object.assign({}, prev, { pdfBusy: true }) })
        var payload = { source: doc.source, drawio: true }
        if (doc.root) payload.root = doc.root
        postJson('/pdf', payload)
          .then(function (result) {
            if (!mounted.current) return
            setUi(function (prev) { return Object.assign({}, prev, { pdfBusy: false, pdfOpen: true }) })
            setPdf({ url: result.url, name: result.name, bytes: result.bytes, warnings: result.warnings || [] })
            setRender(function (prev) { return Object.assign({}, prev, { pdfName: result.name, pdfBytes: result.bytes }) })
          })
          .catch(function (err) {
            if (!mounted.current) return
            setUi(function (prev) { return Object.assign({}, prev, { pdfBusy: false }) })
            showToast('PDF 生成失败：' + String(err && err.message ? err.message : err), 'error', '重试', generatePdf)
          })
      }

      var stopAi = function () {
        if (aiAbort.current) aiAbort.current.abort()
      }

      var generate = function (prompt, selection) {
        var baseSource = doc.source
        if (dirty && doc.source !== SAMPLE) {
          if (!window.confirm('生成会覆盖当前未保存的内容，继续？')) return
        }
        var controller = new AbortController()
        aiAbort.current = controller
        setUi(function (prev) { return Object.assign({}, prev, { aiBusy: true, aiChars: 0, aiText: '', aiError: '', aiOpen: true }) })
        var pending = ''
        var buffer = ''
        var lastPaint = 0
        var payload = { prompt: prompt }
        if (selection && selection.provider && selection.model) {
          payload.provider = selection.provider
          payload.model = selection.model
        }
        fetch(API + '/ai', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).then(function (response) {
          if (!response.ok) {
            return response.json().then(function (body) {
              throw new Error(body && body.error ? body.error : 'AI 服务不可用')
            })
          }
          var reader = response.body.getReader()
          var decoder = new TextDecoder()
          function pump() {
            return reader.read().then(function (step) {
              if (step.done) return
              buffer += decoder.decode(step.value, { stream: true })
              var pieces = buffer.split('\n\n')
              buffer = pieces.pop() || ''
              pieces.forEach(function (piece) {
                var line = piece.split('\n').filter(function (item) { return item.indexOf('data:') === 0 })[0]
                if (!line) return
                var payload
                try { payload = JSON.parse(line.slice(5).trim()) } catch (e) { return }
                if (payload.type === 'start') {
                  setUi(function (prev) { return Object.assign({}, prev, { aiProvider: payload.provider, aiModel: payload.model }) })
                } else if (payload.type === 'delta') {
                  pending += payload.text
                  setSource(pending)
                  var now = Date.now()
                  if (now - lastPaint > 120) {
                    lastPaint = now
                    setUi(function (prev) { return Object.assign({}, prev, { aiChars: pending.length, aiText: pending }) })
                  }
                } else if (payload.type === 'error') {
                  throw new Error(payload.message || '生成失败')
                }
              })
              return pump()
            })
          }
          return pump()
        }).then(function () {
          if (!mounted.current) return
          setUi(function (prev) {
            return Object.assign({}, prev, { aiBusy: false, aiOpen: false, aiChars: pending.length, aiText: pending })
          })
          showToast('已生成 ' + pending.length + ' 字，可直接继续编辑或另存为文件', 'ok', '撤销生成', function () {
            setSource(baseSource)
            setUi(function (prev) { return Object.assign({}, prev, { aiText: '' }) })
          }, 8000)
        }).catch(function (err) {
          if (!mounted.current) return
          if (err && err.name === 'AbortError') {
            setUi(function (prev) { return Object.assign({}, prev, { aiBusy: false, aiChars: pending.length, aiText: pending }) })
            showToast('已停止生成，保留已生成的内容', 'warn')
            return
          }
          setUi(function (prev) { return Object.assign({}, prev, { aiBusy: false, aiError: String(err && err.message ? err.message : err) }) })
        })
      }

      var onDividerDown = function (event) {
        event.preventDefault()
        var body = event.currentTarget.parentElement
        var rect = body.getBoundingClientRect()
        var cover = document.createElement('div')
        cover.className = 'adstudio-drag-cover'
        document.body.appendChild(cover)
        setUi(function (prev) { return Object.assign({}, prev, { dragging: true }) })
        var prevUserSelect = document.body.style.userSelect
        document.body.style.userSelect = 'none'
        var move = function (moveEvent) {
          var pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
          pct = Math.max(22, Math.min(78, pct))
          setUi(function (prev) { return Object.assign({}, prev, { widthPct: pct }) })
        }
        var up = function () {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          cover.remove()
          document.body.style.userSelect = prevUserSelect
          setUi(function (prev) { return Object.assign({}, prev, { dragging: false }) })
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }

      var onDividerKey = function (event) {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          var delta = event.key === 'ArrowLeft' ? -2 : 2
          setUi(function (prev) { return Object.assign({}, prev, { widthPct: Math.max(22, Math.min(78, prev.widthPct + delta)) }) })
        }
      }

      var displayPath = doc.filePath || ''
      if (doc.root && displayPath.indexOf(doc.root) === 0) {
        displayPath = displayPath.slice(doc.root.length).replace(/^\/+/, '') || '.'
      }

      return h('div', { className: 'adstudio-root' },
        h('style', null, CSS),
        h(Toolbar, {
          s: {
            error: render.error, rendering: render.rendering, filePath: doc.filePath, displayPath: displayPath,
            source: doc.source, pdfBusy: ui.pdfBusy, dirty: dirty,
            projectRoot: project.root, projectName: project.name, git: git,
          },
          onNew: function () {
            if (dirty && !window.confirm('新建文档会清空当前未保存的内容，继续？')) return
            setDoc({ source: '', filePath: '', root: doc.root, version: null })
            setBaseline('')
          },
          onOpen: function () { setUi(function (prev) { return Object.assign({}, prev, { openOpen: true }) }) },
          onSave: saveFile,
          onSaveAs: function () {
            setUi(function (prev) { return Object.assign({}, prev, { saveAsOpen: true }) })
          },
          onAi: function () {
            loadModels()
            setUi(function (prev) { return Object.assign({}, prev, { aiOpen: true, aiError: '', aiText: '' }) })
          },
          onPdf: generatePdf,
          onProject: function () { setUi(function (prev) { return Object.assign({}, prev, { projectMenu: true }) }) },
          onGit: function () { setUi(function (prev) { return Object.assign({}, prev, { gitOpen: true }) }) },
          onSettings: function () { setUi(function (prev) { return Object.assign({}, prev, { settingsOpen: true }) }) },
        }),
        h('div', { className: 'adstudio-body' },
          h('div', { className: 'adstudio-pane editor', style: { flex: '0 0 ' + ui.widthPct + '%', width: ui.widthPct + '%' } },
            h('div', { className: 'adstudio-panehead' },
              h('span', null, '源码'),
              h('button', {
                className: 'adstudio-btn adstudio-insert-drawio',
                onClick: function () { setUi(function (prev) { return Object.assign({}, prev, { drawioOpen: true }) }) },
                title: '打开 draw.io 画图，保存后插入到当前光标位置',
              }, '+ draw.io 图'),
              h('span', { className: 'adstudio-spacer' }),
              h('span', { className: 'adstudio-hint' }, 'AsciiDoc · Ctrl+S 保存 · Ctrl+Enter 刷新'),
            ),
            h(Editor, {
              s: { source: doc.source },
              onSource: setSource,
              onCursor: reportCursor,
              onSave: saveFile,
              onRenderNow: function () { requestRender(doc.source) },
            }),
          ),
          h('div', {
            className: 'adstudio-divider' + (ui.dragging ? ' dragging' : ''),
            onPointerDown: onDividerDown,
            onDoubleClick: function () { setUi(function (prev) { return Object.assign({}, prev, { widthPct: 50 }) }) },
            onKeyDown: onDividerKey,
            role: 'separator',
            'aria-orientation': 'vertical',
            'aria-valuenow': Math.round(ui.widthPct),
            'aria-valuemin': 22,
            'aria-valuemax': 78,
            tabIndex: 0,
            title: '拖动调整宽度（双击恢复 50%）',
          }),
          h(Preview, {
            s: {
              html: render.html, warnings: render.warnings, rendering: render.rendering,
              lastRenderMs: render.lastRenderMs, pdfName: render.pdfName, pdfBytes: render.pdfBytes,
              error: render.error, previewWidth: 100 - ui.widthPct,
            },
            onRetry: function () { requestRender(doc.source) },
          }),
        ),
        h(StatusBar, {
          s: {
            source: doc.source, error: render.error, cursor: ui.cursor, krokiOk: render.krokiOk,
            krokiUrl: engine.krokiUrl, asciidoctor: engine.asciidoctor, chromium: engine.chromium,
            workspaceRoot: engine.workspaceRoot, projectRoot: project.root, projectName: project.name, git: git,
            filePath: doc.filePath, autosaveSeconds: engine.autosaveSeconds, autoSavedAt: autoSavedAt,
          },
        }),
        ui.aiOpen ? h(AiDialog, {
          s: {
            aiBusy: ui.aiBusy, aiChars: ui.aiChars, aiText: ui.aiText, aiError: ui.aiError,
            aiProvider: ui.aiProvider, aiModel: ui.aiModel, models: models, model: modelChoice,
          },
          onModelChange: function (next) {
            setModelChoice(next)
            try { localStorage.setItem('adstudio:model:v1', JSON.stringify(next)) } catch (e) { /* ignore */ }
          },
          onClose: function () { if (!ui.aiBusy) setUi(function (prev) { return Object.assign({}, prev, { aiOpen: false }) }) },
          onStop: stopAi,
          onGenerate: generate,
        }) : null,
        ui.pdfOpen ? h(PdfDialog, {
          s: { pdfUrl: pdf.url, pdfName: pdf.name, pdfBytes: pdf.bytes, pdfWarnings: pdf.warnings },
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { pdfOpen: false }) }) },
        }) : null,
        ui.settingsOpen ? h(SettingsDialog, {
          s: {
            krokiUrl: engine.krokiUrl, drawioUrl: engine.drawioUrl, asciidoctor: engine.asciidoctor, autosaveSeconds: engine.autosaveSeconds,
            workspaceRoot: engine.workspaceRoot, sandboxMode: engine.sandboxMode, chromium: engine.chromium,
          },
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { settingsOpen: false }) }) },
          onSaved: function (next) {
            setEngine(function (prev) { return Object.assign({}, prev, { krokiUrl: next.krokiUrl, drawioUrl: next.drawioUrl, autosaveSeconds: typeof next.autosaveSeconds === 'number' ? next.autosaveSeconds : prev.autosaveSeconds }) })
            setUi(function (prev) { return Object.assign({}, prev, { settingsOpen: false }) })
            showToast('设置已更新', 'ok')
            requestRender(doc.source)
          },
        }) : null,
        ui.openOpen ? h(OpenDialog, {
          s: { workspaceRoot: engine.workspaceRoot },
          projectRoot: project.root,
          initialPath: doc.filePath && project.root && doc.filePath.indexOf(project.root) === 0 ? displayPath : (project.root ? '' : (doc.filePath || '')),
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { openOpen: false }) }) },
          onOpened: openFile,
        }) : null,
        ui.saveAsOpen ? h(SaveAsDialog, {
          projectRoot: project.root,
          initialPath: project.root ? (displayPath || '未命名.adoc') : (doc.filePath || 'docs/未命名.adoc'),
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { saveAsOpen: false }) }) },
          onSave: function (path) { saveTo(path, { force: true }) },
        }) : null,
        ui.projectMenu ? h(ProjectMenuDialog, {
          s: { projectRoot: project.root, projectName: project.name, workspaceRoot: engine.workspaceRoot, recent: project.recent },
          onOpenProject: function () { setUi(function (prev) { return Object.assign({}, prev, { projectMenu: false, projectModal: 'open' }) }) },
          onNewProject: function () { setUi(function (prev) { return Object.assign({}, prev, { projectMenu: false, projectModal: 'new' }) }) },
          onOpenRecent: function (root) { applyProject(root) },
          onCloseProject: closeProject,
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { projectMenu: false }) }) },
        }) : null,
        ui.projectModal ? h(ProjectModal, {
          mode: ui.projectModal,
          workspaceRoot: engine.workspaceRoot,
          onOpenProject: function (root) { applyProject(root) },
          onCreateProject: createProject,
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { projectModal: '' }) }) },
        }) : null,
        ui.drawioOpen ? h(DrawioDialog, {
          server: engine.drawioUrl,
          onInsert: insertDrawioBlock,
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { drawioOpen: false }) }) },
        }) : null,
        ui.gitOpen ? h(GitDialog, {
          root: project.root || doc.root || engine.workspaceRoot,
          workspaceRoot: engine.workspaceRoot,
          onToast: showToast,
          onChanged: function () { refreshGit() },
          onClose: function () { setUi(function (prev) { return Object.assign({}, prev, { gitOpen: false }) }) },
        }) : null,
        conflict ? h(ConflictDialog, {
          s: conflict,
          onClose: function () { setConflict(null) },
          onReload: function () {
            postJson('/open', { path: conflict.path, root: doc.root || undefined }).then(function (file) {
              openFile(file)
              setConflict(null)
            }).catch(function (err) {
              showToast('重新载入失败：' + String(err && err.message ? err.message : err), 'error')
            })
          },
          onSaveAs: function () { setConflict(null); setUi(function (prev) { return Object.assign({}, prev, { saveAsOpen: true }) }) },
          onOverwrite: function () { saveTo(conflict.path, { force: true }) },
        }) : null,
        h(Toast, {
          toast: toast,
          onDismiss: function () { setToast(null) },
          onAction: function () { var action = toast && toast.onAction; setToast(null); if (action) action() },
        }),
      )
    }

    return {
      inject: ['slots'],
      apply: function (ctx) {
        var label = function () { return 'AsciiDoc 工作台' }
        ctx.effect(function () {
          return ctx.slots.inject('sidebar.panellist', function () {
            return ctx.slots.register({
              name: 'sidebar.panellist',
              id: 'asciidoc-studio',
              order: 96,
              label: label,
              locale: 'adstudio',
            }, function (props) { return h(Icons, { size: props && props.size ? props.size : 18 }) })
          })
        }, 'asciidoc-studio sidebar icon')
        ctx.effect(function () {
          return ctx.slots.inject('main', function () {
            return ctx.slots.register({ name: 'main', key: 'asciidoc-studio', locale: 'adstudio' }, function () { return h(Studio) })
          })
        }, 'asciidoc-studio main panel')
      },
    }
  },
})
