import { RowDataPacket } from "mysql2"

export interface Comment {
    id: number
    postId: string
    nickname: string
    content: string
    createTime: string
}

/* delete_token 不放进 Comment：它只回传给发留言的那个人，
   列表接口里绝不能出现，否则任何人都能删别人的留言。 */
export interface CommentRow extends RowDataPacket {
    id: number
    post_id: string
    nickname: string
    content: string
    create_time: Date
}
