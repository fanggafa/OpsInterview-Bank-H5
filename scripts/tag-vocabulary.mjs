/**
 * 标签规范化词表。
 *
 * ## 问题现状（2026-12 统计）
 *
 * | 指标 | 数值 |
 * |---|---|
 * | 唯一标签 | 4057 |
 * | 只出现 1 次 | 2597（**64%**）|
 * | 出现 ≥3 次 | 865 |
 *
 * 标签事实上失去了「聚合」能力：想通过标签找「所有排查类题」时，
 * 面对的是 `排查`(100) / `排障`(52) / `定位`(13) / `故障排查`(3) /
 * `排查链路`(6) / `排查顺序`(2) …… 几十种写法。
 *
 * 标签只用于**详情页展示**与**搜索**（`matchKeyword` 会拼进搜索文本），
 * 不参与筛选与持久化，所以规范化是安全的。
 *
 * ## 规范化的三条规则
 *
 * 1. **合并同义写法** → 统一到一个标准词
 * 2. **大小写归一** → 技术名词保留官方写法（Nginx / Redis / Kubernetes），
 *    但同一个词不能两种写法并存
 * 3. **单次标签处理** → 能归入标准词的合并；归不进去的保留（它仍有检索价值）
 */

/** 标准词（受控词表）。新增标签时优先从这里选。 */
export const CANONICAL = [
  // ---- 通用能力 ----
  '排查',
  '性能',
  '高可用',
  '架构',
  '选型',
  '安全',
  '权限',
  '监控',
  '告警',
  '日志',
  '备份',
  '容灾',
  '恢复',
  '幂等',
  '回滚',
  '并发',
  '缓存',
  '持久化',
  '容量',
  '成本',
  '故障演练',
  '变更管理',
  '灰度发布',

  // ---- 基础概念 ----
  '基础',
  '概念',
  '原理',
  '协议',

  // ---- 组件与工具（技术名词，保持官方大小写）----
  'Linux',
  'Kubernetes',
  'Docker',
  'Nginx',
  'HAProxy',
  'LVS',
  'Keepalived',
  'Redis',
  'MySQL',
  'MongoDB',
  'Elasticsearch',
  'Logstash',
  'Filebeat',
  'Kafka',
  'RabbitMQ',
  'Prometheus',
  'Grafana',
  'Ansible',
  'Terraform',
  'Jenkins',
  'GitLab',
  'Git',
  'DNS',
  'TCP',
  'UDP',
  'HTTP',
  'HTTPS',
  'SSH',
  'NAT',
  'iptables',
  'firewalld',
  'Systemd',
  'Shell',
  'Python',
  'JVM',
  'GC',
  'OOM',
  'SQL',
  '索引',
  '分片',
  '副本集',
  '主从复制',
  '哨兵',
  '集群',
  '容器',
  '镜像',
  '编排',
  '服务发现',

  // ---- 云与基础设施 ----
  '云',
  'VPC',
  '负载均衡',
  'CDN',
  '对象存储',
  '块存储',
  '网络',
  '子网',
  '路由',
  '防火墙',

  // ---- 运维体系 ----
  '运维',
  'SRE',
  'SLO',
  'SLI',
  'IaC',
  '配置管理',
  '自动化',
  'CI/CD',
  '监控体系',
  '可观测性',
  '链路追踪',
  '指标',
]

/**
 * 同义/异写 → 标准词。
 *
 * key 用**小写去空格**的形式匹配，这样 `nginx` / `Nginx` / `NGINX`
 * 只需一条规则（见 `normalizeTag` 的匹配顺序）。
 */
export const ALIASES = {
  // 排查
  排障: '排查',
  排错: '排查',
  定位: '排查',
  故障排查: '排查',
  故障定位: '排查',
  排查命令: '排查',
  排查顺序: '排查',
  排查链路: '排查',
  排查工具: '排查',
  性能排查: '排查',
  网络排查: '排查',
  丢包定位: '排查',
  入侵排查: '排查',

  // 基础
  基础概念: '基础',
  核心概念: '概念',
  概念辨析: '概念',
  入门: '基础',
  基础知识: '基础',

  // 性能
  优化: '性能',
  性能优化: '性能',
  调优: '性能',
  性能调优: '性能',
  参数调优: '性能',

  // 高可用
  冗余: '高可用',
  主备: '高可用',
  ha: '高可用',
  高可用评估: '高可用',
  高可用选型: '高可用',
  高可用形态: '高可用',

  // 备份容灾
  灾备: '容灾',
  备份恢复: '备份',
  数据恢复: '恢复',

  // 监控告警
  报警: '告警',
  监控高可用: '监控',
  监控体系: '监控',

  // 安全
  认证: '权限',
  授权: '权限',
  安全加固: '安全',

  // 云
  云计算: '云',
  云原生: '云',

  // 其他常见异写
  基础设施即代码: 'IaC',
  链路: '链路追踪',
  分布式锁: '并发',
}

/** 统一大小写的技术名词（小写 key → 官方写法） */
export const CASE_FIX = {
  nginx: 'Nginx',
  redis: 'Redis',
  mysql: 'MySQL',
  mongodb: 'MongoDB',
  docker: 'Docker',
  kubernetes: 'Kubernetes',
  k8s: 'Kubernetes',
  haproxy: 'HAProxy',
  keepalived: 'Keepalived',
  elasticsearch: 'Elasticsearch',
  logstash: 'Logstash',
  filebeat: 'Filebeat',
  kafka: 'Kafka',
  rabbitmq: 'RabbitMQ',
  prometheus: 'Prometheus',
  grafana: 'Grafana',
  ansible: 'Ansible',
  terraform: 'Terraform',
  jenkins: 'Jenkins',
  gitlab: 'GitLab',
  git: 'Git',
  dns: 'DNS',
  tcp: 'TCP',
  udp: 'UDP',
  http: 'HTTP',
  https: 'HTTPS',
  ssh: 'SSH',
  nat: 'NAT',
  iptables: 'iptables',
  firewalld: 'firewalld',
  systemd: 'Systemd',
  shell: 'Shell',
  python: 'Python',
  jvm: 'JVM',
  gc: 'GC',
  oom: 'OOM',
  sql: 'SQL',
  explain: 'EXPLAIN',
  ack: 'ACK',
  quorum: 'Quorum',
  rss: 'RSS',
  playbook: 'Playbook',
  pipeline: 'Pipeline',
  zset: 'ZSet',
  offset: 'offset',
  service: 'Service',
  token: 'Token',
  partition: 'Partition',
  role: 'Role',
  lag: 'LAG',
  exchange: 'Exchange',
  return: 'RETURN',
  keepalive: 'keepalive',
  'keep-alive': 'keepalive',
  'set-e': 'set -e',
  'gitlab ci': 'GitLab CI',
  gitlabci: 'GitLab CI',
}
