
import './App.css'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Home } from './page/home'
import { Resume } from './page/resume'
import { Blog } from './page/blog'
import { BlogChat } from './page/blogChat'
import { Header } from './component/header'
import { Footer } from './component/footer'
import { Post } from './page/post'
import { Admin } from './page/admin'
import { AdminComments } from './page/adminComments'
import { PostEditor } from './page/postEditor'
import { Galaxy } from './page/galaxy'
import { ScrollToTop } from './component/scrollToTop'
import { Loading } from './component/loading'
import './styles/pageTransition.css'

const FrameworkDocs = lazy(() => import('./page/frameworkDocs').then(module => ({ default: module.FrameworkDocs })))

function App() {
  const location = useLocation()

  return (
    <>
      <ScrollToTop />
      <Header />
      {/* key={pathname}：路径一变就让整棵路由子树重新挂载，
          pageTransition.css 里那些入场动画才会重播。
          不加 key 的话，/blog/p1 → /blog/p2 是同一个 Post 组件复用，
          DOM 没重建，动画不会触发。 */}
      <Routes key={location.pathname} location={location}>
        <Route path='/' element={<Home />} />
        <Route path='/resume' element={<Resume />} />
        <Route path='/blog' element={<Blog />} />
        <Route path='/ask' element={<BlogChat />} />
        <Route path='/blog/p46' element={<Navigate replace to='/blog/p2' />} />
        <Route path='/blog/p54' element={<Navigate replace to='/blog/p10' />} />
        <Route path='/blog/p9' element={<Navigate replace to='/blog/p31' />} />
        <Route path='/blog/p53' element={<Navigate replace to='/blog/p31' />} />
        <Route path='/blog/:id' element={<Post />} />
        {/* 编辑要放在 /blog/:id 之后不冲突：路由按段数匹配，
            /blog/p5/edit 有三段，不会命中两段的 /blog/:id */}
        <Route path='/blog/:id/edit' element={<PostEditor />} />
        <Route path='/galaxy' element={<Galaxy />} />
        <Route path='/framework/*' element={
          <Suspense fallback={<Loading text="正在加载框架文档" />}>
            <FrameworkDocs />
          </Suspense>
        } />
        <Route path='/admin' element={<Admin />} />
        <Route path='/admin/comments' element={<AdminComments />} />
        <Route path='/admin/new' element={<PostEditor />} />
      </Routes>
      <Footer />
    </>
  )
}

export default App
