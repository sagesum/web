import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import './framework.css'

const STAGES = [
  ['validate', '验证清单'],
  ['register', '创建与注册'],
  ['inject', '注入引用'],
  ['initialize', '按序初始化'],
  ['run', '运行时访问'],
  ['destroy', '销毁与清理'],
] as const

const COUNTER_DEPENDENCY = '[Inject] private CounterModel _model;'

const COUNTER_LOOKUP = `public void Increment()
{
    var model = GetModel<CounterModel>();
    model.Count.Update(n => n + 1);
}`

const COUNTER_INCREMENT = `public void Increment()
{
    _model.Count.Update(n => n + 1);
}`

const BASIC_EXAMPLE = `var arch = Architecture.Create();
arch.RegisterModel(new BasicCounterModel());
arch.RegisterService(new BasicCounterService(arch));
arch.Initialize();

arch.GetService<BasicCounterService>().Increment();
int count = arch.GetModel<BasicCounterModel>().Count; // 1`

const EXAMPLE = `using System;
using CatAndFish.Core;

public sealed class CounterModel : IModel, IDisposable
{
    public Bindable<int> Count { get; } = new(0);
    public void Dispose() => Count.Dispose();
}

public readonly struct CounterCommitted : IEvent
{
    public CounterCommitted(int count) => Count = count;
    public int Count { get; }
}

public sealed class CounterService : BaseService
{
    ${COUNTER_DEPENDENCY}

    // 计算新值并写回，变化时通知订阅者。
${COUNTER_INCREMENT.split('\n').map(line => '    ' + line).join('\n')}

    // 发布一条消息，保留发布时的计数。
    public void Commit() => Publish(new CounterCommitted(_model.Count.Value));
}

public static class CounterExample
{
    public static void Run()
    {
        var manifest = new ArchitectureManifest();
        manifest.AddModel<CounterModel>();
        manifest.AddService<CounterService>();
        manifest.Validate();

        // Build 成功时，注册、注入和初始化都已完成。
        var architecture = ArchitectureBuilder.Build(manifest);
        try
        {
            var model = architecture.GetModel<CounterModel>();
            using var stateSub = model.Count.Subscribe(
                value => Console.WriteLine(value), emitCurrent: true);
            using var eventSub = architecture.Subscribe<CounterCommitted>(
                message => Console.WriteLine($"已提交 {message.Count}"));
            var counter = architecture.GetService<CounterService>();
            counter.Increment();
            counter.Commit();
        }
        finally
        {
            architecture.Destroy();
        }
    }
}`

function FrameworkChapter({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details className="framework-chapter" id={id}>
      <summary>{title}</summary>
      <div className="chapter-content">{children}</div>
    </details>
  )
}

export function Framework() {
  const { hash } = useLocation()
  const [stage, setStage] = useState<(typeof STAGES)[number][0]>('validate')
  const [demo, setDemo] = useState({
    value: 0,
    observed: 0,
    received: 0,
    subscribed: true,
    message: '已订阅。状态订阅收到初始值 0。',
  })

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'CatAndFishFramework · 核心导览'
    return () => { document.title = previousTitle }
  }, [])

  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1))
      if (!target) return
      const chapter = target.closest('details')
      if (chapter) chapter.open = true
      target.scrollIntoView()
    })
    return () => cancelAnimationFrame(frame)
  }, [hash])

  function increment() {
    setDemo(current => {
      const value = current.value + 1
      return {
        ...current,
        value,
        observed: current.subscribed ? value : current.observed,
        message: current.subscribed ? 'Model 已更新，状态订阅收到新值。' : 'Model 已更新，当前没有状态订阅。',
      }
    })
  }

  function publish() {
    setDemo(current => ({
      ...current,
      received: current.received + Number(current.subscribed),
      message: current.subscribed ? '订阅者收到一次提交事件。' : '已发布提交事件，当前没有事件订阅。',
    }))
  }

  function toggleSubscription() {
    setDemo(current => {
      const subscribed = !current.subscribed
      return {
        ...current,
        subscribed,
        observed: subscribed ? current.value : current.observed,
        message: subscribed ? '已重新订阅。状态订阅收到当前值，之前的事件不会重放。' : '已取消状态和事件订阅。',
      }
    })
  }

  return (
    <main className="framework-page">
      <nav className="framework-jumps" aria-label="框架导览">
        <a href="#core">核心架构</a>
        <a href="#inject">依赖注入</a>
        <a href="#features">框架特性</a>
        <a href="#appendix">交互手册</a>
      </nav>
      <section className="framework-hero" aria-labelledby="page-title">
        <div>
          <h1 id="page-title"><span>CatAndFish</span><span>Framework</span></h1>
          <p className="subtitle">Unity 框架核心导览</p>
          <p className="intro">从一次点击加分开始，看表现层怎样调用 Service，以及 Model 里的数据怎样成为界面上的结果。</p>
          <p className="status">开发中 · 依据当前 Core 源码</p>
        </div>

        <section className="core-roles" id="core" aria-labelledby="core-title">
          <h2 id="core-title">Model、Service 和表现层怎么协作</h2>
          <div className="role-flow">
            <div className="role-card">
              <strong>引擎层（表现层）</strong>
              <p>接收点击，通过架构取得 Service 并调用。</p>
              <span className="role-arrow" aria-hidden="true">→</span>
            </div>
            <div className="role-boundary">
              <p className="role-boundary-title"><code>Architecture</code> · 管理已注册实例</p>
              <div className="role-flow">
                <div className="role-card">
                  <strong>Service</strong>
                  <p>执行加分规则，修改 Model。</p>
                  <span className="role-arrow" aria-hidden="true">→</span>
                </div>
                <div className="role-card">
                  <strong>Model</strong>
                  <p>保存当前分数 <code>Count</code>。</p>
                </div>
              </div>
            </div>
          </div>
          <p className="role-return"><code>Model → 表现层</code>　操作完成后，表现层读取同一个 Model 并显示最新分数。</p>
          <p className="role-wiring"><code>Architecture</code> 提供注册与获取入口，内部的 <code>IocContainer</code> 按类型保存实例。图里的边框表示它管理哪些对象。</p>
        </section>
      </section>

      <section className="framework-section" id="core-example" aria-labelledby="core-example-title">
        <div className="framework-section-heading">
          <h2 id="core-example-title">从注册到显示，走一遍最小调用</h2>
          <p>分数用一个普通 <code>int</code> 保存。表现层在调用 Service 之后读回结果。</p>
        </div>
        <div className="example">
          <figure className="framework-code">
            <figcaption>C# · 注册与调用片段</figcaption>
            <pre tabIndex={0} aria-label="核心架构代码"><code>{BASIC_EXAMPLE}</code></pre>
          </figure>
          <div className="foundation-chain">
            <h3>调用顺序</h3>
            <ol>
              <li>入口登记项目里的 <code>BasicCounterModel</code> 和 <code>BasicCounterService</code>，再初始化架构。</li>
              <li>表现层调用 <code>Increment()</code>。Service 把 Model 的 <code>Count</code> 加一。</li>
              <li>表现层用 <code>GetModel</code> 取回同一个对象，显示分数 1。</li>
            </ol>
            <p className="foundation-note">用完架构后，调用 <code>Destroy()</code> 清理。</p>
          </div>
        </div>
      </section>

      <section className="framework-section framework-features" id="features" aria-labelledby="features-title">
        <h2 id="features-title">框架特性</h2>
        <FrameworkChapter id="inject" title="依赖注入 [Inject]">
          <p className="chapter-question">同样是让分数加一。把 <code>CounterService</code> 对 <code>CounterModel</code> 的依赖从方法体提到字段，让 Builder 在启动时准备好引用。</p>
          <div className="inject-comparison">
            <figure className="framework-code">
              <figcaption>优化前 · 调用方法时获取 Model</figcaption>
              <pre tabIndex={0} aria-label="优化前的代码"><code>{COUNTER_LOOKUP}</code></pre>
            </figure>
            <figure className="framework-code">
              <figcaption>优化后 · 装配时注入 Model</figcaption>
              <pre tabIndex={0} aria-label="优化后的代码"><code>{COUNTER_DEPENDENCY}{'\n\n'}{COUNTER_INCREMENT}</code></pre>
            </figure>
          </div>
          <h3 className="inject-result">改了什么</h3>
          <ul className="inject-notes">
            <li><strong>依赖更容易看见。</strong>在类的字段上就能看出 Service 需要哪个 Model。多个方法可以直接使用同一引用。</li>
            <li><strong>漏登记更早暴露。</strong>方法内查询缺少 Model 时，会在调用到 <code>GetModel()</code> 时报错。声明注入后，<code>Validate()</code> 在 Builder 创建对象前就能发现这个问题。</li>
            <li><strong>装配时统一赋值。</strong>Builder 先注册实例，再填入标记为 <code>[Inject]</code> 的可写字段或属性。<code>OnInit()</code> 已能使用这些引用，需要约定初始化先后时再声明 <code>[InitializeAfter]</code>。</li>
          </ul>
        </FrameworkChapter>

        <FrameworkChapter id="editor" title="Unity 编辑器配置">
          <p className="chapter-question">把<a href="#example">带注入的计数器示例</a>里的 <code>CounterModel</code> 和 <code>CounterService</code> 加入项目，再在编辑模式配置启动器。</p>
          <ol className="editor-steps">
            <li className="mechanism">
              <h3>添加场景启动器</h3>
              <p>在 Hierarchy 创建一个独立根对象，添加 <code>ArchitectureBootstrap</code>。在 Inspector 的「架构配置」里选择已有配置，或点「+ 创建配置」。</p>
            </li>
            <li className="mechanism">
              <h3>登记 Service 和 Model</h3>
              <p>在「服务列表 · Services」点「+ 添加」，选 <code>CounterService</code>。编辑器能根据 <code>[Inject]</code> 补齐 <code>CounterModel</code>，在「数据列表 · Models」里确认它已加入。</p>
            </li>
            <li className="mechanism">
              <h3>检查装配和启动顺序</h3>
              <p>若一个服务接口有多个候选，在「Service 接口绑定」选择实现。看到「检查通过」后，展开「初始化顺序」查看启动计划。</p>
            </li>
            <li className="mechanism">
              <h3>查看运行时状态</h3>
              <p>进入 Play，启动器会读取这份配置。打开 <code>CatAndFish → 框架 → Model 数据查看器</code>，即可只读查看框架已经登记的 Model。</p>
            </li>
          </ol>
        </FrameworkChapter>

        <FrameworkChapter id="signals" title="响应式状态 Bindable<T>">
          <p><code>Update()</code> 计算并写回新值，再用比较器判断是否通知。<code>emitCurrent: true</code> 会在建立订阅时送出当前值。引用对象内部变更可以通过 <code>Mutate()</code> 显式通知。</p>
        </FrameworkChapter>

        <FrameworkChapter id="events" title="类型事件 IEvent">
          <p><code>Architecture.Publish(value)</code> 找到对应的 <code>EventChannel&lt;T&gt;</code>，同步调用已登记的回调。通过 <code>Subscribe&lt;T&gt;()</code> 返回的句柄可解除订阅。</p>
        </FrameworkChapter>

        <FrameworkChapter id="lifecycle" title="统一装配与生命周期">
          <p className="chapter-question">清单、注入和初始化怎样组成一次启动？</p>
          <div className="build">
            <div className="steps" role="group" aria-label="查看生命周期步骤">
              {STAGES.map(([id, label], index) => (
                <button key={id} type="button" aria-controls={`stage-${id}`}
                  aria-pressed={stage === id} onClick={() => setStage(id)}>
                  <span className="step-number" aria-hidden="true">0{index + 1}</span> {label}
                </button>
              ))}
            </div>
            <div className="detail-region" aria-live="polite">
              <div className="step-detail" id="stage-validate" hidden={stage !== 'validate'}>
                <h3><code>ArchitectureManifest.Validate()</code></h3>
                <p>检查待注册的 Model、Service 和接口实现，校验注入目标，再根据 <code>[InitializeAfter]</code> 计算初始化顺序。改动清单后，需要重新验证。</p>
              </div>
              <div className="step-detail" id="stage-register" hidden={stage !== 'register'}>
                <h3><code>ArchitectureBuilder.Build(manifest)</code></h3>
                <p>Builder 根据已验证的清单创建全部实例，再把它们登记到架构持有的 IoC 容器。服务接口与选中的具体类型可以指向同一个实例。</p>
              </div>
              <div className="step-detail" id="stage-inject" hidden={stage !== 'inject'}>
                <h3><code>[Inject]</code> · 取得已有实例</h3>
                <p>实例登记完成后，<code>DependencyInjector</code> 为带有 <code>[Inject]</code> 的字段或属性填写引用。构造函数执行在注入之前，需要引用的工作可以放到 <code>OnInit()</code>。</p>
              </div>
              <div className="step-detail" id="stage-initialize" hidden={stage !== 'initialize'}>
                <h3><code>[InitializeAfter]</code> · 确定先后</h3>
                <p>架构按计划依次调用 <code>IInitializable.Initialize()</code>，<code>BaseService</code> 将它转发到 <code>OnInit()</code>。如果服务 B 依赖服务 A 的初始化结果，就在 B 上声明 <code>[InitializeAfter(typeof(A))]</code>。初始化顺序有循环时，清单验证会报错。</p>
              </div>
              <div className="step-detail" id="stage-run" hidden={stage !== 'run'}>
                <h3><code>GetService&lt;T&gt;()</code> / <code>GetModel&lt;T&gt;()</code></h3>
                <p><code>Build()</code> 成功返回后，调用方可以从架构获取已登记实例。Service 执行规则并写入 Model，观察者通过事件或绑定响应变化。</p>
              </div>
              <div className="step-detail" id="stage-destroy" hidden={stage !== 'destroy'}>
                <h3><code>Architecture.Destroy()</code></h3>
                <p>架构先清空事件通道，再按初始化的逆序清理已初始化对象，并处理容器中其余可释放对象。相同实例只释放一次，最后清除容器和全局入口。</p>
              </div>
            </div>
          </div>
        </FrameworkChapter>

        <FrameworkChapter id="example" title="带注入的计数器示例">
          <p className="chapter-question">把清单、依赖注入和两种通知接在一起。</p>
          <div className="example">
            <div>
              <h3>调用顺序</h3>
              <ol>
                <li>把类型登记进清单，验证后由 Builder 创建实例并填好引用。</li>
                <li>调用 <code>Increment()</code> 更新计数。调用 <code>Commit()</code> 发布包含当前计数的事件。</li>
                <li>通过 <code>finally</code> 销毁架构。Model 负责释放自己拥有的绑定。</li>
              </ol>
              <div className="demo">
                <h3>试一次计数通知</h3>
                <div className="counters">
                  <div><strong>{demo.value}</strong><span>Model 当前值</span></div>
                  <div><strong>{demo.observed}</strong><span>绑定收到的值</span></div>
                  <div><strong>{demo.received}</strong><span>收到的事件数</span></div>
                </div>
                <div className="actions">
                  <button type="button" onClick={increment}>增加 1</button>
                  <button type="button" onClick={publish}>发布提交事件</button>
                  <button type="button" onClick={toggleSubscription}>{demo.subscribed ? '取消订阅' : '重新订阅'}</button>
                </div>
                <p className="demo-result" role="status">{demo.message}</p>
              </div>
            </div>
            <figure className="framework-code">
              <figcaption>C# · Builder 装配入口</figcaption>
              <pre tabIndex={0} aria-label="计数器装配示例"><code>{EXAMPLE}</code></pre>
            </figure>
          </div>
        </FrameworkChapter>

        <FrameworkChapter id="extensions" title="工厂注册">
          <p>需要传构造参数时，把工厂传给 <code>AddModel&lt;T&gt;(factory)</code> 或 <code>AddService&lt;T&gt;(factory)</code>。Builder 在创建阶段调用工厂，再注册返回的实例。</p>
        </FrameworkChapter>

        <FrameworkChapter id="service-bindings" title="服务接口绑定">
          <p>先登记具体服务，再通过 <code>Bind&lt;TContract, TImplementation&gt;()</code> 选定实现。通过接口和具体类型取得的是同一个实例。</p>
        </FrameworkChapter>
      </section>
      <section id="appendix" className="framework-source" aria-label="附录">
        <a href="/blog/p38">框架交互手册（附录）</a>
        <p>源码范围 <code>Assets/CatAndFishFramework/Core</code> 与 <code>Editor</code></p>
      </section>
    </main>
  )
}
