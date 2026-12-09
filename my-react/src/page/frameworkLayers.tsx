import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import './frameworkLayers.css'

function Node({ chapter, title, summary, className = '' }: {
  chapter: string; title: string; summary: string; className?: string
}) {
  return (
    <div className={`item ${className}`}>
      <h3>
        <Link className="node" to={`/framework/${chapter}`}>
          <span><strong>{title}</strong><small>{summary}</small></span>
          <span className="node-arrow" aria-hidden="true">→</span>
        </Link>
      </h3>
    </div>
  )
}

function Connector({ children, className = '' }: { children: string; className?: string }) {
  return (
    <div className={`stem ${className}`}>
      <div className="wire" aria-hidden="true" />
      <span>{children}</span>
      <div className="wire" aria-hidden="true" />
      <i aria-hidden="true" />
    </div>
  )
}

function Layer({ id, title, summary, children }: { id: string; title: string; summary: string; children: ReactNode }) {
  const { hash } = useLocation()
  const targeted = hash === '#' + id
  const [open, setOpen] = useState(targeted)

  useEffect(() => {
    if (targeted) setOpen(true)
  }, [targeted])

  return (
    <section id={id} className={`group ${id}`}>
      <h2>
        <button type="button" className="layer" aria-expanded={open} aria-controls={`${id}-contents`} onClick={() => setOpen(value => !value)}>
          <span><strong>{title}</strong><small>{summary}</small></span>
          <span className="toggle" aria-hidden="true" />
        </button>
      </h2>
      <div id={`${id}-contents`} className="reveal" data-open={open} inert={!open}>
        <div>{children}</div>
      </div>
    </section>
  )
}

export function FrameworkLayers() {
  return (
    <main className="framework-layer-page" aria-labelledby="framework-index-title">
      <header>
        <h1 id="framework-index-title">CatAndFishFramework</h1>
        <p>展开任一层，沿箭头查看各部分的关系。</p>
        <nav aria-label="框架文档">
          <Link className="guide-link" to="/framework/modules">查看功能模块 →</Link>
          <Link className="guide-link" to="/framework/core-explorer">核心框架交互手册 →</Link>
        </nav>
      </header>

      <div className="framework-layer-diagram">
        <Layer id="unity" title="Unity 启动与配置" summary="场景启动 · Inspector 配置 · 日志接入">
          <div className="contents">
            <div className="flow">
              <Node chapter="unity-startup" title="场景启动" summary="ArchitectureBootstrap" />
              <Connector>读取</Connector>
              <Node chapter="unity-config" title="架构配置" summary="ArchitectureConfig" />
            </div>
            <div className="side">
              <Node chapter="unity-log" title="日志接入" summary="UnityLogOutput" />
            </div>
          </div>
        </Layer>
        <Connector className="layer-link startup-link">通过配置启动框架</Connector>
        <Layer id="architecture" title="Architecture 层" summary="数据与服务 · 事件与状态 · 装配与生命周期">
          <div className="contents flow">
            <Node chapter="core-modules" title="引入功能模块" summary="选择需要的服务和数据" />
            <Connector>登记 Service 与 Model</Connector>
            <Node chapter="core-composition" title="装配与生命周期" summary="验证、创建、注入和初始化" />
            <Connector>创建并注册实例</Connector>
            <Node chapter="core-injection" title="[Inject] 依赖注入" summary="按成员类型取得依赖并赋值" />
            <Connector>注入后初始化</Connector>
            <Node chapter="core-architecture" title="Architecture" summary="框架类 · 运行时入口" className="hub" />
            <div className="junction" aria-hidden="true" />
            <div className="branches">
              <div className="branch">
                <Connector>管理</Connector>
                <Node chapter="core-model" title="Model" summary="保存共享状态" />
                <Connector>可借此通知状态变化</Connector>
                <Node chapter="core-binding" title="响应式状态" summary="订阅值与集合变化" />
              </div>
              <div className="branch">
                <Connector>管理</Connector>
                <Node chapter="core-service" title="Service" summary="执行规则和功能" />
              </div>
              <div className="branch">
                <Connector>分发</Connector>
                <Node chapter="core-events" title="事件" summary="发布、订阅和取消订阅" />
              </div>
            </div>
          </div>
        </Layer>
        <div className="directions">
          <Connector className="layer-link command">玩家操作调用服务</Connector>
          <Connector className="layer-link feedback">状态变化或事件通知</Connector>
        </div>
        <Layer id="presentation" title="Unity 表现层" summary="接收玩家操作 · 显示游戏状态">
          <div className="contents flow">
            <Node chapter="presentation-input" title="操作 → Service" summary="把玩家操作交给游戏规则处理" />
            <Node chapter="presentation-output" title="状态变化 → 界面" summary="订阅数据变化或框架事件" />
          </div>
        </Layer>
      </div>
    </main>
  )
}
