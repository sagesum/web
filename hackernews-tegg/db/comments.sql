-- 游客评论表
-- 用法：mysql -uroot -p --default-character-set=utf8mb4 myblog < db/comments.sql

CREATE TABLE IF NOT EXISTS comments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    post_id VARCHAR(20) NOT NULL COMMENT '所属文章 id',
    nickname VARCHAR(20) NOT NULL COMMENT '游客昵称',
    content VARCHAR(500) NOT NULL COMMENT '留言内容',
    delete_token CHAR(32) NOT NULL COMMENT '游客删除凭证，只回传给发留言的人',
    ip VARCHAR(45) NOT NULL DEFAULT '' COMMENT 'IPv4 或 IPv6',
    status TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 正常 / 0 待审 / 2 已删除',
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_post (post_id, status, id),
    KEY idx_ip (ip, id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci;
