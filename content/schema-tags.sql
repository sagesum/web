-- 标签体系：白名单表 + 文章关联表
-- 用关联表而不是在 posts 上塞 JSON：
--   1) 要按标签反查文章（"所有 unity 的"），JSON 得全表扫再过滤
--   2) 要统计每个标签下有多少篇，关联表一条 GROUP BY 就够
--   3) 标签改名/合并时，关联表改一行，JSON 要改几十篇正文

CREATE TABLE IF NOT EXISTS tags (
    name    varchar(32)  NOT NULL COMMENT '英文标识，用作 url 和前端取值',
    label   varchar(32)  NOT NULL COMMENT '显示名',
    color   varchar(16)  NOT NULL DEFAULT '#7dd3fc' COMMENT '星图节点/胶囊的颜色',
    sort_no int          NOT NULL DEFAULT 0,
    PRIMARY KEY (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT ='标签白名单';

CREATE TABLE IF NOT EXISTS post_tags (
    post_id  varchar(36) NOT NULL,
    tag_name varchar(32) NOT NULL,
    PRIMARY KEY (post_id, tag_name),
    KEY idx_tag (tag_name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT ='文章-标签';

-- 白名单：只允许用这里存在的标签，避免 "unity"/"Unity"/"游戏引擎" 三种写法并存
INSERT INTO tags (name, label, color, sort_no) VALUES
    ('unity',    'Unity',        '#7dd3fc', 10),
    ('csharp',   'C#',           '#a78bfa', 20),
    ('render',   '渲染',         '#f0abfc', 30),
    ('perf',     '性能优化',     '#fbbf24', 40),
    ('arch',     '架构设计',     '#34d399', 50),
    ('algo',     '算法',         '#22d3ee', 60),
    ('react',    'React',        '#38bdf8', 70),
    ('frontend', '前端',         '#93c5fd', 80),
    ('egg',      'Egg.js',       '#fb923c', 90),
    ('backend',  '后端',         '#f472b6', 100),
    ('mysql',    'MySQL',        '#fca5a5', 110),
    ('devops',   '部署运维',     '#a3e635', 120),
    ('note',     '随记',         '#94a3b8', 130)
ON DUPLICATE KEY UPDATE label = VALUES(label), color = VALUES(color), sort_no = VALUES(sort_no);

-- 补录只有数据库种子、没有 Markdown 标签的早期文章。
INSERT IGNORE INTO post_tags (post_id, tag_name)
SELECT p.id, t.name
FROM posts p
JOIN tags t ON (t.name = 'unity' AND p.id IN ('p12', 'p14', 'p15', 'p16'))
    OR (t.name = 'csharp' AND p.id = 'p14')
    OR (t.name = 'render' AND p.id IN ('p12', 'p15'))
    OR (t.name = 'perf' AND p.id IN ('p12', 'p15'))
    OR (t.name = 'note' AND p.id = 'p16')
    OR (t.name = 'frontend' AND p.id IN ('p17', 'p18', 'p19', 'p20', 'p21', 'p22', 'p23'))
    OR (t.name = 'react' AND p.id IN ('p17', 'p18', 'p20', 'p21', 'p23'))
    OR (t.name = 'backend' AND p.id IN ('p24', 'p25', 'p26', 'p27', 'p28', 'p29', 'p30'))
    OR (t.name = 'egg' AND p.id = 'p24')
    OR (t.name = 'mysql' AND p.id IN ('p25', 'p28', 'p30'))
    OR (t.name = 'devops' AND p.id IN ('p29', 'p30'));
