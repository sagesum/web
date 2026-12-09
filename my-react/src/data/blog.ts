
export interface PostSummary{
    id:string
    title:string
    coverUrl?:string        
    createTime:string       
    isPublished:boolean
    viewCount:number
    likeCount:number
}

export interface Post extends PostSummary{
    content:string
}

export interface PostTag {
    name: string
    label: string
}
