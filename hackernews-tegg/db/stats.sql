-- 文章统计字段 + 点赞表
--
-- 执行顺序：comments.sql → posts_seed.sql → 本文件
-- posts 表必须已经存在。
--
-- 只需要执行一次。如果重跑报 Duplicate column name 'view_count'，
-- 说明统计字段已经存在。

ALTER TABLE posts
    ADD COLUMN view_count INT UNSIGNED NOT NULL DEFAULT 0,
    ADD COLUMN like_count INT UNSIGNED NOT NULL DEFAULT 0;

-- 点赞去重表：主键 (post_id, ip)，同一 IP 对同一篇文章只会成功加一次
CREATE TABLE IF NOT EXISTS post_likes (
    post_id VARCHAR(20) NOT NULL,
    ip VARCHAR(45) NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, ip)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci;
