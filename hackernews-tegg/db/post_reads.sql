CREATE TABLE IF NOT EXISTS post_reads (
    post_id VARCHAR(36) NOT NULL,
    reader_id BINARY(16) NOT NULL,
    PRIMARY KEY (post_id, reader_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_general_ci;
