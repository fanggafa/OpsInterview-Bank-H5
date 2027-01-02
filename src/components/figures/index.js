/**
 * 插图注册表：把答案里的 [[图:id]] 映射到内联 SVG 组件。
 *
 * 为什么用内联 SVG 而不是图片文件：
 * - 零额外请求、可离线、随主题自动变色（用 currentColor 与 --fig-* 变量）
 * - 不引入 v-html，标记只认白名单 id，避免 XSS
 *
 * ## 为什么是「异步组件」
 *
 * 这里共 489 张图。早先是 379 条**同步** `import`，Rollup 会把它们
 * 全部塞进同一个共享 chunk —— 实测产出 `gestures-*.js` **1293.9 KB**，
 * 占全部 JS（1522 KB）的 **85%**，而且被首屏同步依赖：
 * 用户只想看一道题，却要先下完 379 个 SVG。
 *
 * 改成 `defineAsyncComponent` 后每张图是**独立 chunk**，只有真正渲染某个 id 时
 * 才去加载它（同一张图第二次渲染会走缓存）。代价是首次渲染某张图多一次
 * 几十毫秒的请求，换来首屏少下 1 MB 以上 —— 这个交换非常划算。
 *
 * `suspensible: false` 是刻意的：让异步组件不要挂到上层 `<Suspense>` 上，
 * 否则一张图没加载完会把整页内容一起挂起（白屏），而这里只该图自己占位。
 *
 * 新增插图：在 figures/ 下加一个 .vue 组件，然后在下面登记一行。
 * **不要手写这一大段** —— 跑 `node scripts/async-figures.mjs --write` 重新生成。
 * 注意：id 一经使用就不要改名（题库里的 [[图:id]] 会失效），
 *       tests/figures.test.js 会校验「所有引用的 id 都已注册」。
 */
import { defineAsyncComponent } from 'vue'

const IdpFourLayers = defineAsyncComponent({
  loader: () => import('./IdpFourLayers.vue'),
  suspensible: false,
})
const PlatformBuildBuyTco = defineAsyncComponent({
  loader: () => import('./PlatformBuildBuyTco.vue'),
  suspensible: false,
})
const EaaSProvisionFlow = defineAsyncComponent({
  loader: () => import('./EaaSProvisionFlow.vue'),
  suspensible: false,
})
const PlatformTenantIsolation = defineAsyncComponent({
  loader: () => import('./PlatformTenantIsolation.vue'),
  suspensible: false,
})
const PlatformDriftGovernance = defineAsyncComponent({
  loader: () => import('./PlatformDriftGovernance.vue'),
  suspensible: false,
})
const PlatformMigrationDualTrack = defineAsyncComponent({
  loader: () => import('./PlatformMigrationDualTrack.vue'),
  suspensible: false,
})
const RegistryDownFallback = defineAsyncComponent({
  loader: () => import('./RegistryDownFallback.vue'),
  suspensible: false,
})
const DiscoveryReliabilityFactors = defineAsyncComponent({
  loader: () => import('./DiscoveryReliabilityFactors.vue'),
  suspensible: false,
})
const GatewayLargeUpload = defineAsyncComponent({
  loader: () => import('./GatewayLargeUpload.vue'),
  suspensible: false,
})
const ProxySelectionTree = defineAsyncComponent({
  loader: () => import('./ProxySelectionTree.vue'),
  suspensible: false,
})
const AiopsThreeYearRoadmap = defineAsyncComponent({
  loader: () => import('./AiopsThreeYearRoadmap.vue'),
  suspensible: false,
})
const EsYellowRedTriage = defineAsyncComponent({
  loader: () => import('./EsYellowRedTriage.vue'),
  suspensible: false,
})
const FilebeatAtLeastOnce = defineAsyncComponent({
  loader: () => import('./FilebeatAtLeastOnce.vue'),
  suspensible: false,
})
const K8sLogStdoutFlow = defineAsyncComponent({
  loader: () => import('./K8sLogStdoutFlow.vue'),
  suspensible: false,
})
const KafkaRetentionDisk = defineAsyncComponent({
  loader: () => import('./KafkaRetentionDisk.vue'),
  suspensible: false,
})
const BastionApprovalRecycle = defineAsyncComponent({
  loader: () => import('./BastionApprovalRecycle.vue'),
  suspensible: false,
})
const PythonCronCost = defineAsyncComponent({
  loader: () => import('./PythonCronCost.vue'),
  suspensible: false,
})
const OpenVsClosedModel = defineAsyncComponent({
  loader: () => import('./OpenVsClosedModel.vue'),
  suspensible: false,
})
const InferenceBottleneckStages = defineAsyncComponent({
  loader: () => import('./InferenceBottleneckStages.vue'),
  suspensible: false,
})
const LlmCostCacheRouting = defineAsyncComponent({
  loader: () => import('./LlmCostCacheRouting.vue'),
  suspensible: false,
})
const LlmEvalRegression = defineAsyncComponent({
  loader: () => import('./LlmEvalRegression.vue'),
  suspensible: false,
})
const GoJsonPitfalls = defineAsyncComponent({
  loader: () => import('./GoJsonPitfalls.vue'),
  suspensible: false,
})
const GoBuildInternalFlow = defineAsyncComponent({
  loader: () => import('./GoBuildInternalFlow.vue'),
  suspensible: false,
})
const GoK8sResourcesTuning = defineAsyncComponent({
  loader: () => import('./GoK8sResourcesTuning.vue'),
  suspensible: false,
})
const GoInitOrder = defineAsyncComponent({
  loader: () => import('./GoInitOrder.vue'),
  suspensible: false,
})
const CicdReleaseFlow = defineAsyncComponent({
  loader: () => import('./CicdReleaseFlow.vue'),
  suspensible: false,
})
const K8sUpgradeMigration = defineAsyncComponent({
  loader: () => import('./K8sUpgradeMigration.vue'),
  suspensible: false,
})
const HpaLagTriage = defineAsyncComponent({
  loader: () => import('./HpaLagTriage.vue'),
  suspensible: false,
})
const SemverVsCommitHash = defineAsyncComponent({
  loader: () => import('./SemverVsCommitHash.vue'),
  suspensible: false,
})
const MajorUpgradeShadow = defineAsyncComponent({
  loader: () => import('./MajorUpgradeShadow.vue'),
  suspensible: false,
})
const CicdConceptsToolchain = defineAsyncComponent({
  loader: () => import('./CicdConceptsToolchain.vue'),
  suspensible: false,
})
const MrQualityGates = defineAsyncComponent({
  loader: () => import('./MrQualityGates.vue'),
  suspensible: false,
})
const CiRunnerElasticPool = defineAsyncComponent({
  loader: () => import('./CiRunnerElasticPool.vue'),
  suspensible: false,
})
const TerraformStateLock = defineAsyncComponent({
  loader: () => import('./TerraformStateLock.vue'),
  suspensible: false,
})
const AnsibleVaultKeyFlow = defineAsyncComponent({
  loader: () => import('./AnsibleVaultKeyFlow.vue'),
  suspensible: false,
})
const ConfigMgmtSelection = defineAsyncComponent({
  loader: () => import('./ConfigMgmtSelection.vue'),
  suspensible: false,
})
const ProcMemoryGrowthTriage = defineAsyncComponent({
  loader: () => import('./ProcMemoryGrowthTriage.vue'),
  suspensible: false,
})
const DiskIoTriage = defineAsyncComponent({
  loader: () => import('./DiskIoTriage.vue'),
  suspensible: false,
})
const FreeUsedVsAvailable = defineAsyncComponent({
  loader: () => import('./FreeUsedVsAvailable.vue'),
  suspensible: false,
})
const NginxErrorLogKeys = defineAsyncComponent({
  loader: () => import('./NginxErrorLogKeys.vue'),
  suspensible: false,
})
const NginxRequestPhases = defineAsyncComponent({
  loader: () => import('./NginxRequestPhases.vue'),
  suspensible: false,
})
const VlanSameCross = defineAsyncComponent({
  loader: () => import('./VlanSameCross.vue'),
  suspensible: false,
})
const EgressBandwidthImpact = defineAsyncComponent({
  loader: () => import('./EgressBandwidthImpact.vue'),
  suspensible: false,
})
const GrafanaRolePractices = defineAsyncComponent({
  loader: () => import('./GrafanaRolePractices.vue'),
  suspensible: false,
})
const LogScanStructure = defineAsyncComponent({
  loader: () => import('./LogScanStructure.vue'),
  suspensible: false,
})
const VectorDbSelectionFramework = defineAsyncComponent({
  loader: () => import('./VectorDbSelectionFramework.vue'),
  suspensible: false,
})
const ElkToChLoki = defineAsyncComponent({
  loader: () => import('./ElkToChLoki.vue'),
  suspensible: false,
})
const DbSelectionFlow = defineAsyncComponent({
  loader: () => import('./DbSelectionFlow.vue'),
  suspensible: false,
})
const DbStackConvergence = defineAsyncComponent({
  loader: () => import('./DbStackConvergence.vue'),
  suspensible: false,
})
const DataArchivingFlow = defineAsyncComponent({
  loader: () => import('./DataArchivingFlow.vue'),
  suspensible: false,
})
const MysqlSqlExecution = defineAsyncComponent({
  loader: () => import('./MysqlSqlExecution.vue'),
  suspensible: false,
})
const ShardingStrategies = defineAsyncComponent({
  loader: () => import('./ShardingStrategies.vue'),
  suspensible: false,
})
const RedisSentinelFailover = defineAsyncComponent({
  loader: () => import('./RedisSentinelFailover.vue'),
  suspensible: false,
})
const PgDiskSurgeTriage = defineAsyncComponent({
  loader: () => import('./PgDiskSurgeTriage.vue'),
  suspensible: false,
})
const OraclePlanTools = defineAsyncComponent({
  loader: () => import('./OraclePlanTools.vue'),
  suspensible: false,
})
const SqlserverMaxMemory = defineAsyncComponent({
  loader: () => import('./SqlserverMaxMemory.vue'),
  suspensible: false,
})
const MongodbColdHotTier = defineAsyncComponent({
  loader: () => import('./MongodbColdHotTier.vue'),
  suspensible: false,
})
const JvmCpuHighChain = defineAsyncComponent({
  loader: () => import('./JvmCpuHighChain.vue'),
  suspensible: false,
})
const JvmOomTriage = defineAsyncComponent({
  loader: () => import('./JvmOomTriage.vue'),
  suspensible: false,
})
const JvmDeadlockDetect = defineAsyncComponent({
  loader: () => import('./JvmDeadlockDetect.vue'),
  suspensible: false,
})
const JvmGcAlgorithms = defineAsyncComponent({
  loader: () => import('./JvmGcAlgorithms.vue'),
  suspensible: false,
})
const EscapeAnalysisEffects = defineAsyncComponent({
  loader: () => import('./EscapeAnalysisEffects.vue'),
  suspensible: false,
})
const TomcatMaxthreadsCalc = defineAsyncComponent({
  loader: () => import('./TomcatMaxthreadsCalc.vue'),
  suspensible: false,
})
const ServiceDownTriage = defineAsyncComponent({
  loader: () => import('./ServiceDownTriage.vue'),
  suspensible: false,
})
const ServiceSlowTriage = defineAsyncComponent({
  loader: () => import('./ServiceSlowTriage.vue'),
  suspensible: false,
})
const CascadeFailureDefense = defineAsyncComponent({
  loader: () => import('./CascadeFailureDefense.vue'),
  suspensible: false,
})
const TrafficDropTriage = defineAsyncComponent({
  loader: () => import('./TrafficDropTriage.vue'),
  suspensible: false,
})
const SnapshotNotBackup = defineAsyncComponent({
  loader: () => import('./SnapshotNotBackup.vue'),
  suspensible: false,
})
const HostFailureRecovery = defineAsyncComponent({
  loader: () => import('./HostFailureRecovery.vue'),
  suspensible: false,
})
const P2vV2vPitfalls = defineAsyncComponent({
  loader: () => import('./P2vV2vPitfalls.vue'),
  suspensible: false,
})
const VmCpuOvercommitRatio = defineAsyncComponent({
  loader: () => import('./VmCpuOvercommitRatio.vue'),
  suspensible: false,
})
const DiskSlowLowUtil = defineAsyncComponent({
  loader: () => import('./DiskSlowLowUtil.vue'),
  suspensible: false,
})
const BackupMediaCost = defineAsyncComponent({
  loader: () => import('./BackupMediaCost.vue'),
  suspensible: false,
})
const CloudBackupGaps = defineAsyncComponent({
  loader: () => import('./CloudBackupGaps.vue'),
  suspensible: false,
})
const CloudCostHiddenItems = defineAsyncComponent({
  loader: () => import('./CloudCostHiddenItems.vue'),
  suspensible: false,
})
const AutoscalingShrinkFlow = defineAsyncComponent({
  loader: () => import('./AutoscalingShrinkFlow.vue'),
  suspensible: false,
})
const RegionFailureDecision = defineAsyncComponent({
  loader: () => import('./RegionFailureDecision.vue'),
  suspensible: false,
})
const CloudDbSelection = defineAsyncComponent({
  loader: () => import('./CloudDbSelection.vue'),
  suspensible: false,
})
const CloudMigrationPhases = defineAsyncComponent({
  loader: () => import('./CloudMigrationPhases.vue'),
  suspensible: false,
})
const VpcWhyAndComponents = defineAsyncComponent({
  loader: () => import('./VpcWhyAndComponents.vue'),
  suspensible: false,
})
const DbCloudSyncPhases = defineAsyncComponent({
  loader: () => import('./DbCloudSyncPhases.vue'),
  suspensible: false,
})
const DbOnlineMigration = defineAsyncComponent({
  loader: () => import('./DbOnlineMigration.vue'),
  suspensible: false,
})
const DbArchDesignOrder = defineAsyncComponent({
  loader: () => import('./DbArchDesignOrder.vue'),
  suspensible: false,
})
const MultiDbSkillReuse = defineAsyncComponent({
  loader: () => import('./MultiDbSkillReuse.vue'),
  suspensible: false,
})
const SeckillFunnel = defineAsyncComponent({
  loader: () => import('./SeckillFunnel.vue'),
  suspensible: false,
})
const PerfOptimizeLoop = defineAsyncComponent({
  loader: () => import('./PerfOptimizeLoop.vue'),
  suspensible: false,
})
const ThinProvisioningRisk = defineAsyncComponent({
  loader: () => import('./ThinProvisioningRisk.vue'),
  suspensible: false,
})
const AzFailureSurvival = defineAsyncComponent({
  loader: () => import('./AzFailureSurvival.vue'),
  suspensible: false,
})
const GatewayCapacityMath = defineAsyncComponent({
  loader: () => import('./GatewayCapacityMath.vue'),
  suspensible: false,
})
const AIOpsEvalFramework = defineAsyncComponent({
  loader: () => import('./AIOpsEvalFramework.vue'),
  suspensible: false,
})
const AnomalyByMetricShape = defineAsyncComponent({
  loader: () => import('./AnomalyByMetricShape.vue'),
  suspensible: false,
})
const LogIntelligencePipeline = defineAsyncComponent({
  loader: () => import('./LogIntelligencePipeline.vue'),
  suspensible: false,
})
const RcaThreeLevelFunnel = defineAsyncComponent({
  loader: () => import('./RcaThreeLevelFunnel.vue'),
  suspensible: false,
})
const LlmAssistantCapabilityLevels = defineAsyncComponent({
  loader: () => import('./LlmAssistantCapabilityLevels.vue'),
  suspensible: false,
})
const AutoRemediationFlow = defineAsyncComponent({
  loader: () => import('./AutoRemediationFlow.vue'),
  suspensible: false,
})
const GoTimeoutTriage = defineAsyncComponent({
  loader: () => import('./GoTimeoutTriage.vue'),
  suspensible: false,
})
const GoHighLatencyLowCpu = defineAsyncComponent({
  loader: () => import('./GoHighLatencyLowCpu.vue'),
  suspensible: false,
})
const GoMaxprocsContainer = defineAsyncComponent({
  loader: () => import('./GoMaxprocsContainer.vue'),
  suspensible: false,
})
const GoObserveThreeLayers = defineAsyncComponent({
  loader: () => import('./GoObserveThreeLayers.vue'),
  suspensible: false,
})
const GoLogDesign = defineAsyncComponent({
  loader: () => import('./GoLogDesign.vue'),
  suspensible: false,
})
const PgVacuumMvcc = defineAsyncComponent({
  loader: () => import('./PgVacuumMvcc.vue'),
  suspensible: false,
})
const PgMysqlTwoRoots = defineAsyncComponent({
  loader: () => import('./PgMysqlTwoRoots.vue'),
  suspensible: false,
})
const ObPaxosReplica = defineAsyncComponent({
  loader: () => import('./ObPaxosReplica.vue'),
  suspensible: false,
})
const LsmCompaction = defineAsyncComponent({
  loader: () => import('./LsmCompaction.vue'),
  suspensible: false,
})
const ObVsTidbScale = defineAsyncComponent({
  loader: () => import('./ObVsTidbScale.vue'),
  suspensible: false,
})
const OracleRacCacheFusion = defineAsyncComponent({
  loader: () => import('./OracleRacCacheFusion.vue'),
  suspensible: false,
})
const OracleDgProtectionModes = defineAsyncComponent({
  loader: () => import('./OracleDgProtectionModes.vue'),
  suspensible: false,
})
const SqlserverClusteredVsNon = defineAsyncComponent({
  loader: () => import('./SqlserverClusteredVsNon.vue'),
  suspensible: false,
})
const MvccPgVsMysql = defineAsyncComponent({
  loader: () => import('./MvccPgVsMysql.vue'),
  suspensible: false,
})
const VectorIndexAnnTypes = defineAsyncComponent({
  loader: () => import('./VectorIndexAnnTypes.vue'),
  suspensible: false,
})
const DnsResolve = defineAsyncComponent({
  loader: () => import('./DnsResolve.vue'),
  suspensible: false,
})
const DnsRecordTypes = defineAsyncComponent({
  loader: () => import('./DnsRecordTypes.vue'),
  suspensible: false,
})
const IptablesChainFlow = defineAsyncComponent({
  loader: () => import('./IptablesChainFlow.vue'),
  suspensible: false,
})
const NginxLocationMatch = defineAsyncComponent({
  loader: () => import('./NginxLocationMatch.vue'),
  suspensible: false,
})
const NginxProxyPass = defineAsyncComponent({
  loader: () => import('./NginxProxyPass.vue'),
  suspensible: false,
})
const RaidLevels = defineAsyncComponent({
  loader: () => import('./RaidLevels.vue'),
  suspensible: false,
})
const Backup321 = defineAsyncComponent({
  loader: () => import('./Backup321.vue'),
  suspensible: false,
})
const MysqlReplicationFlow = defineAsyncComponent({
  loader: () => import('./MysqlReplicationFlow.vue'),
  suspensible: false,
})
const EsShardReplica = defineAsyncComponent({
  loader: () => import('./EsShardReplica.vue'),
  suspensible: false,
})
const MultiAzArch = defineAsyncComponent({
  loader: () => import('./MultiAzArch.vue'),
  suspensible: false,
})
const K8sRollingUpdate = defineAsyncComponent({
  loader: () => import('./K8sRollingUpdate.vue'),
  suspensible: false,
})
const TcpHandshake = defineAsyncComponent({
  loader: () => import('./TcpHandshake.vue'),
  suspensible: false,
})
const LvsModes = defineAsyncComponent({
  loader: () => import('./LvsModes.vue'),
  suspensible: false,
})
const RedisPersistence = defineAsyncComponent({
  loader: () => import('./RedisPersistence.vue'),
  suspensible: false,
})
const MonitorLayers = defineAsyncComponent({
  loader: () => import('./MonitorLayers.vue'),
  suspensible: false,
})
const ContainerVsVm = defineAsyncComponent({
  loader: () => import('./ContainerVsVm.vue'),
  suspensible: false,
})
const CpuBottleneckTree = defineAsyncComponent({
  loader: () => import('./CpuBottleneckTree.vue'),
  suspensible: false,
})
const JvmMemoryAreas = defineAsyncComponent({
  loader: () => import('./JvmMemoryAreas.vue'),
  suspensible: false,
})
const MqDelivery = defineAsyncComponent({
  loader: () => import('./MqDelivery.vue'),
  suspensible: false,
})
const MongoReplicaShard = defineAsyncComponent({
  loader: () => import('./MongoReplicaShard.vue'),
  suspensible: false,
})
const DeployStrategies = defineAsyncComponent({
  loader: () => import('./DeployStrategies.vue'),
  suspensible: false,
})
const GitAreas = defineAsyncComponent({
  loader: () => import('./GitAreas.vue'),
  suspensible: false,
})
const ShellSafety = defineAsyncComponent({
  loader: () => import('./ShellSafety.vue'),
  suspensible: false,
})
const BastionAccess = defineAsyncComponent({
  loader: () => import('./BastionAccess.vue'),
  suspensible: false,
})
const AutomationFlow = defineAsyncComponent({
  loader: () => import('./AutomationFlow.vue'),
  suspensible: false,
})
const VmCpuOvercommit = defineAsyncComponent({
  loader: () => import('./VmCpuOvercommit.vue'),
  suspensible: false,
})
const IncidentFlow = defineAsyncComponent({
  loader: () => import('./IncidentFlow.vue'),
  suspensible: false,
})
const SlowServiceLayers = defineAsyncComponent({
  loader: () => import('./SlowServiceLayers.vue'),
  suspensible: false,
})
const DeployIncidentTriage = defineAsyncComponent({
  loader: () => import('./DeployIncidentTriage.vue'),
  suspensible: false,
})
const HttpStatusGroups = defineAsyncComponent({
  loader: () => import('./HttpStatusGroups.vue'),
  suspensible: false,
})
const MysqlIndexLookup = defineAsyncComponent({
  loader: () => import('./MysqlIndexLookup.vue'),
  suspensible: false,
})
const DockerLayers = defineAsyncComponent({
  loader: () => import('./DockerLayers.vue'),
  suspensible: false,
})
const CacheProblems = defineAsyncComponent({
  loader: () => import('./CacheProblems.vue'),
  suspensible: false,
})
const AlertFunnel = defineAsyncComponent({
  loader: () => import('./AlertFunnel.vue'),
  suspensible: false,
})
const WaitNotComputeTree = defineAsyncComponent({
  loader: () => import('./WaitNotComputeTree.vue'),
  suspensible: false,
})
const HalfUsersDimensions = defineAsyncComponent({
  loader: () => import('./HalfUsersDimensions.vue'),
  suspensible: false,
})
const DualActivePhases = defineAsyncComponent({
  loader: () => import('./DualActivePhases.vue'),
  suspensible: false,
})
const HourlySpikeTriage = defineAsyncComponent({
  loader: () => import('./HourlySpikeTriage.vue'),
  suspensible: false,
})
const IntermittentIssueStrategy = defineAsyncComponent({
  loader: () => import('./IntermittentIssueStrategy.vue'),
  suspensible: false,
})
const RedisTimeoutPaths = defineAsyncComponent({
  loader: () => import('./RedisTimeoutPaths.vue'),
  suspensible: false,
})
const MidnightCpuSurge = defineAsyncComponent({
  loader: () => import('./MidnightCpuSurge.vue'),
  suspensible: false,
})
const ReplicationLagTriage = defineAsyncComponent({
  loader: () => import('./ReplicationLagTriage.vue'),
  suspensible: false,
})
const FixedTimeSlowness = defineAsyncComponent({
  loader: () => import('./FixedTimeSlowness.vue'),
  suspensible: false,
})
const MultiRegionLayers = defineAsyncComponent({
  loader: () => import('./MultiRegionLayers.vue'),
  suspensible: false,
})
const ConfigDriftDecision = defineAsyncComponent({
  loader: () => import('./ConfigDriftDecision.vue'),
  suspensible: false,
})
const CodeVsEnvBisect = defineAsyncComponent({
  loader: () => import('./CodeVsEnvBisect.vue'),
  suspensible: false,
})
const MemoryGrowthDecision = defineAsyncComponent({
  loader: () => import('./MemoryGrowthDecision.vue'),
  suspensible: false,
})
const RestartTriggers = defineAsyncComponent({
  loader: () => import('./RestartTriggers.vue'),
  suspensible: false,
})
const DiskFullSafeTriage = defineAsyncComponent({
  loader: () => import('./DiskFullSafeTriage.vue'),
  suspensible: false,
})
const MicroserviceObservability = defineAsyncComponent({
  loader: () => import('./MicroserviceObservability.vue'),
  suspensible: false,
})
const AlertFatigueTriage = defineAsyncComponent({
  loader: () => import('./AlertFatigueTriage.vue'),
  suspensible: false,
})
const MonitorBlindSpots = defineAsyncComponent({
  loader: () => import('./MonitorBlindSpots.vue'),
  suspensible: false,
})
const EnvParityGap = defineAsyncComponent({
  loader: () => import('./EnvParityGap.vue'),
  suspensible: false,
})
const ZombieVsOrphan = defineAsyncComponent({
  loader: () => import('./ZombieVsOrphan.vue'),
  suspensible: false,
})
const InodeVsBlock = defineAsyncComponent({
  loader: () => import('./InodeVsBlock.vue'),
  suspensible: false,
})
const NicePriorityLevels = defineAsyncComponent({
  loader: () => import('./NicePriorityLevels.vue'),
  suspensible: false,
})
const FlowVsCongestion = defineAsyncComponent({
  loader: () => import('./FlowVsCongestion.vue'),
  suspensible: false,
})
const HttpCodeTriage = defineAsyncComponent({
  loader: () => import('./HttpCodeTriage.vue'),
  suspensible: false,
})
const CurlLayers = defineAsyncComponent({
  loader: () => import('./CurlLayers.vue'),
  suspensible: false,
})
const ObjectVsFileSystem = defineAsyncComponent({
  loader: () => import('./ObjectVsFileSystem.vue'),
  suspensible: false,
})
const LiveMigrationPhases = defineAsyncComponent({
  loader: () => import('./LiveMigrationPhases.vue'),
  suspensible: false,
})
const MqComparison = defineAsyncComponent({
  loader: () => import('./MqComparison.vue'),
  suspensible: false,
})
const KafkaIsrMechanism = defineAsyncComponent({
  loader: () => import('./KafkaIsrMechanism.vue'),
  suspensible: false,
})
const EsThreadPoolTriage = defineAsyncComponent({
  loader: () => import('./EsThreadPoolTriage.vue'),
  suspensible: false,
})
const PrometheusScaling = defineAsyncComponent({
  loader: () => import('./PrometheusScaling.vue'),
  suspensible: false,
})
const MongoOplogFlow = defineAsyncComponent({
  loader: () => import('./MongoOplogFlow.vue'),
  suspensible: false,
})
const WiredTigerMechanisms = defineAsyncComponent({
  loader: () => import('./WiredTigerMechanisms.vue'),
  suspensible: false,
})
const RedisMemoryMetrics = defineAsyncComponent({
  loader: () => import('./RedisMemoryMetrics.vue'),
  suspensible: false,
})
const RedisFailoverTriage = defineAsyncComponent({
  loader: () => import('./RedisFailoverTriage.vue'),
  suspensible: false,
})
const K8sWorkloadTypes = defineAsyncComponent({
  loader: () => import('./K8sWorkloadTypes.vue'),
  suspensible: false,
})
const K8sNotReadyLayers = defineAsyncComponent({
  loader: () => import('./K8sNotReadyLayers.vue'),
  suspensible: false,
})
const CiPipelineStages = defineAsyncComponent({
  loader: () => import('./CiPipelineStages.vue'),
  suspensible: false,
})
const TestPyramid = defineAsyncComponent({
  loader: () => import('./TestPyramid.vue'),
  suspensible: false,
})
const GitBranchStrategies = defineAsyncComponent({
  loader: () => import('./GitBranchStrategies.vue'),
  suspensible: false,
})
const RolloutStrategies = defineAsyncComponent({
  loader: () => import('./RolloutStrategies.vue'),
  suspensible: false,
})
const PipelineExitCode = defineAsyncComponent({
  loader: () => import('./PipelineExitCode.vue'),
  suspensible: false,
})
const XargsSafeUsage = defineAsyncComponent({
  loader: () => import('./XargsSafeUsage.vue'),
  suspensible: false,
})
const HardeningChecklist = defineAsyncComponent({
  loader: () => import('./HardeningChecklist.vue'),
  suspensible: false,
})
const IncidentResponseOrder = defineAsyncComponent({
  loader: () => import('./IncidentResponseOrder.vue'),
  suspensible: false,
})
const IptablesPolicyVsRule = defineAsyncComponent({
  loader: () => import('./IptablesPolicyVsRule.vue'),
  suspensible: false,
})
const LvsForwardModes = defineAsyncComponent({
  loader: () => import('./LvsForwardModes.vue'),
  suspensible: false,
})
const TerraformVsAnsible = defineAsyncComponent({
  loader: () => import('./TerraformVsAnsible.vue'),
  suspensible: false,
})
const MysqlIsolationLevels = defineAsyncComponent({
  loader: () => import('./MysqlIsolationLevels.vue'),
  suspensible: false,
})
const RdsHaComparison = defineAsyncComponent({
  loader: () => import('./RdsHaComparison.vue'),
  suspensible: false,
})
const JvmOomTypes = defineAsyncComponent({
  loader: () => import('./JvmOomTypes.vue'),
  suspensible: false,
})
const MergeVsRebase = defineAsyncComponent({
  loader: () => import('./MergeVsRebase.vue'),
  suspensible: false,
})
const GitlabComponents = defineAsyncComponent({
  loader: () => import('./GitlabComponents.vue'),
  suspensible: false,
})
const EsQueryVsFilter = defineAsyncComponent({
  loader: () => import('./EsQueryVsFilter.vue'),
  suspensible: false,
})
const VmDiskFormats = defineAsyncComponent({
  loader: () => import('./VmDiskFormats.vue'),
  suspensible: false,
})
const NginxVsApacheModel = defineAsyncComponent({
  loader: () => import('./NginxVsApacheModel.vue'),
  suspensible: false,
})
const TimeWaitReason = defineAsyncComponent({
  loader: () => import('./TimeWaitReason.vue'),
  suspensible: false,
})
const UrlToRender = defineAsyncComponent({
  loader: () => import('./UrlToRender.vue'),
  suspensible: false,
})
const RedisArchEvolution = defineAsyncComponent({
  loader: () => import('./RedisArchEvolution.vue'),
  suspensible: false,
})
const K8sProbes = defineAsyncComponent({
  loader: () => import('./K8sProbes.vue'),
  suspensible: false,
})
const K8sServiceTypes = defineAsyncComponent({
  loader: () => import('./K8sServiceTypes.vue'),
  suspensible: false,
})
const CrashLoopTriage = defineAsyncComponent({
  loader: () => import('./CrashLoopTriage.vue'),
  suspensible: false,
})
const PrometheusMetricTypes = defineAsyncComponent({
  loader: () => import('./PrometheusMetricTypes.vue'),
  suspensible: false,
})
const NginxTimingSplit = defineAsyncComponent({
  loader: () => import('./NginxTimingSplit.vue'),
  suspensible: false,
})
const BPlusTreeReason = defineAsyncComponent({
  loader: () => import('./BPlusTreeReason.vue'),
  suspensible: false,
})
const LeftmostPrefix = defineAsyncComponent({
  loader: () => import('./LeftmostPrefix.vue'),
  suspensible: false,
})
const ExplainFields = defineAsyncComponent({
  loader: () => import('./ExplainFields.vue'),
  suspensible: false,
})
const K8sResourcesQos = defineAsyncComponent({
  loader: () => import('./K8sResourcesQos.vue'),
  suspensible: false,
})
const LvsThreeLayers = defineAsyncComponent({
  loader: () => import('./LvsThreeLayers.vue'),
  suspensible: false,
})
const VpcLayers = defineAsyncComponent({
  loader: () => import('./VpcLayers.vue'),
  suspensible: false,
})
const EsShardDesign = defineAsyncComponent({
  loader: () => import('./EsShardDesign.vue'),
  suspensible: false,
})
const DnsFailureLayers = defineAsyncComponent({
  loader: () => import('./DnsFailureLayers.vue'),
  suspensible: false,
})
const DnsNdotsSearch = defineAsyncComponent({
  loader: () => import('./DnsNdotsSearch.vue'),
  suspensible: false,
})
const MultiARecords = defineAsyncComponent({
  loader: () => import('./MultiARecords.vue'),
  suspensible: false,
})
const ConntrackFull = defineAsyncComponent({
  loader: () => import('./ConntrackFull.vue'),
  suspensible: false,
})
const FirewalldVsIptables = defineAsyncComponent({
  loader: () => import('./FirewalldVsIptables.vue'),
  suspensible: false,
})
const TomcatRequestFlow = defineAsyncComponent({
  loader: () => import('./TomcatRequestFlow.vue'),
  suspensible: false,
})
const Cpu100Locate = defineAsyncComponent({
  loader: () => import('./Cpu100Locate.vue'),
  suspensible: false,
})
const AnsibleVarPriority = defineAsyncComponent({
  loader: () => import('./AnsibleVarPriority.vue'),
  suspensible: false,
})
const ShellQuotes = defineAsyncComponent({
  loader: () => import('./ShellQuotes.vue'),
  suspensible: false,
})
const LeastPrivilegeLayers = defineAsyncComponent({
  loader: () => import('./LeastPrivilegeLayers.vue'),
  suspensible: false,
})
const TlsCertLifecycle = defineAsyncComponent({
  loader: () => import('./TlsCertLifecycle.vue'),
  suspensible: false,
})
const RsyncIncremental = defineAsyncComponent({
  loader: () => import('./RsyncIncremental.vue'),
  suspensible: false,
})
const CephComponents = defineAsyncComponent({
  loader: () => import('./CephComponents.vue'),
  suspensible: false,
})
const KvmVsXenVmware = defineAsyncComponent({
  loader: () => import('./KvmVsXenVmware.vue'),
  suspensible: false,
})
const LvsScheduling = defineAsyncComponent({
  loader: () => import('./LvsScheduling.vue'),
  suspensible: false,
})
const GitStash = defineAsyncComponent({
  loader: () => import('./GitStash.vue'),
  suspensible: false,
})
const TcpdumpConnectFail = defineAsyncComponent({
  loader: () => import('./TcpdumpConnectFail.vue'),
  suspensible: false,
})
const RateVsIrate = defineAsyncComponent({
  loader: () => import('./RateVsIrate.vue'),
  suspensible: false,
})
const ObservabilityPillars = defineAsyncComponent({
  loader: () => import('./ObservabilityPillars.vue'),
  suspensible: false,
})
const MongoEsrPrinciple = defineAsyncComponent({
  loader: () => import('./MongoEsrPrinciple.vue'),
  suspensible: false,
})
const MongoDeployModes = defineAsyncComponent({
  loader: () => import('./MongoDeployModes.vue'),
  suspensible: false,
})
const SloErrorBudget = defineAsyncComponent({
  loader: () => import('./SloErrorBudget.vue'),
  suspensible: false,
})
const OncallResponseFlow = defineAsyncComponent({
  loader: () => import('./OncallResponseFlow.vue'),
  suspensible: false,
})
const TcpVsUdp = defineAsyncComponent({
  loader: () => import('./TcpVsUdp.vue'),
  suspensible: false,
})
const HttpsTlsHandshake = defineAsyncComponent({
  loader: () => import('./HttpsTlsHandshake.vue'),
  suspensible: false,
})
const HttpCacheLevels = defineAsyncComponent({
  loader: () => import('./HttpCacheLevels.vue'),
  suspensible: false,
})
const CdnPrinciples = defineAsyncComponent({
  loader: () => import('./CdnPrinciples.vue'),
  suspensible: false,
})
const KeepaliveVsHeartbeat = defineAsyncComponent({
  loader: () => import('./KeepaliveVsHeartbeat.vue'),
  suspensible: false,
})
const SsVsNetstat = defineAsyncComponent({
  loader: () => import('./SsVsNetstat.vue'),
  suspensible: false,
})
const TracerouteVsMtr = defineAsyncComponent({
  loader: () => import('./TracerouteVsMtr.vue'),
  suspensible: false,
})
const CrossDcNetwork = defineAsyncComponent({
  loader: () => import('./CrossDcNetwork.vue'),
  suspensible: false,
})
const PingFailTriage = defineAsyncComponent({
  loader: () => import('./PingFailTriage.vue'),
  suspensible: false,
})
const BackupVsDr = defineAsyncComponent({
  loader: () => import('./BackupVsDr.vue'),
  suspensible: false,
})
const BackupDesignElements = defineAsyncComponent({
  loader: () => import('./BackupDesignElements.vue'),
  suspensible: false,
})
const StorageActiveActive = defineAsyncComponent({
  loader: () => import('./StorageActiveActive.vue'),
  suspensible: false,
})
const HotColdTiering = defineAsyncComponent({
  loader: () => import('./HotColdTiering.vue'),
  suspensible: false,
})
const EsIlmStages = defineAsyncComponent({
  loader: () => import('./EsIlmStages.vue'),
  suspensible: false,
})
const LokiVsElk = defineAsyncComponent({
  loader: () => import('./LokiVsElk.vue'),
  suspensible: false,
})
const EsOomTriage = defineAsyncComponent({
  loader: () => import('./EsOomTriage.vue'),
  suspensible: false,
})
const LogTraceCorrelation = defineAsyncComponent({
  loader: () => import('./LogTraceCorrelation.vue'),
  suspensible: false,
})
const ShellOperators = defineAsyncComponent({
  loader: () => import('./ShellOperators.vue'),
  suspensible: false,
})
const BackgroundRunModes = defineAsyncComponent({
  loader: () => import('./BackgroundRunModes.vue'),
  suspensible: false,
})
const ShellTestSytax = defineAsyncComponent({
  loader: () => import('./ShellTestSytax.vue'),
  suspensible: false,
})
const FindExecVsXargs = defineAsyncComponent({
  loader: () => import('./FindExecVsXargs.vue'),
  suspensible: false,
})
const ZeroTrustVsPerimeter = defineAsyncComponent({
  loader: () => import('./ZeroTrustVsPerimeter.vue'),
  suspensible: false,
})
const KubeProxyModes = defineAsyncComponent({
  loader: () => import('./KubeProxyModes.vue'),
  suspensible: false,
})
const NodeMaintenanceFlow = defineAsyncComponent({
  loader: () => import('./NodeMaintenanceFlow.vue'),
  suspensible: false,
})
const PodEvictedTriage = defineAsyncComponent({
  loader: () => import('./PodEvictedTriage.vue'),
  suspensible: false,
})
const ConfigMapVsSecret = defineAsyncComponent({
  loader: () => import('./ConfigMapVsSecret.vue'),
  suspensible: false,
})
const MqBacklogTriage = defineAsyncComponent({
  loader: () => import('./MqBacklogTriage.vue'),
  suspensible: false,
})
const MqOrderingGuarantee = defineAsyncComponent({
  loader: () => import('./MqOrderingGuarantee.vue'),
  suspensible: false,
})
const MqBroadcastVsCluster = defineAsyncComponent({
  loader: () => import('./MqBroadcastVsCluster.vue'),
  suspensible: false,
})
const KafkaPartitionPlanning = defineAsyncComponent({
  loader: () => import('./KafkaPartitionPlanning.vue'),
  suspensible: false,
})
const CloudServiceModels = defineAsyncComponent({
  loader: () => import('./CloudServiceModels.vue'),
  suspensible: false,
})
const SlbVsAlb = defineAsyncComponent({
  loader: () => import('./SlbVsAlb.vue'),
  suspensible: false,
})
const CrossVpcConnect = defineAsyncComponent({
  loader: () => import('./CrossVpcConnect.vue'),
  suspensible: false,
})
const CloudLatencyTriage = defineAsyncComponent({
  loader: () => import('./CloudLatencyTriage.vue'),
  suspensible: false,
})
const MetricCardinality = defineAsyncComponent({
  loader: () => import('./MetricCardinality.vue'),
  suspensible: false,
})
const ProcessStates = defineAsyncComponent({
  loader: () => import('./ProcessStates.vue'),
  suspensible: false,
})
const BootFlow = defineAsyncComponent({
  loader: () => import('./BootFlow.vue'),
  suspensible: false,
})
const Signals = defineAsyncComponent({
  loader: () => import('./Signals.vue'),
  suspensible: false,
})
const SelinuxModes = defineAsyncComponent({
  loader: () => import('./SelinuxModes.vue'),
  suspensible: false,
})
const AuditReplay = defineAsyncComponent({
  loader: () => import('./AuditReplay.vue'),
  suspensible: false,
})
const SuspiciousAccountTriage = defineAsyncComponent({
  loader: () => import('./SuspiciousAccountTriage.vue'),
  suspensible: false,
})
const SecretManagement = defineAsyncComponent({
  loader: () => import('./SecretManagement.vue'),
  suspensible: false,
})
const SqlInjection = defineAsyncComponent({
  loader: () => import('./SqlInjection.vue'),
  suspensible: false,
})
const PythonGil = defineAsyncComponent({
  loader: () => import('./PythonGil.vue'),
  suspensible: false,
})
const PythonConcurrency = defineAsyncComponent({
  loader: () => import('./PythonConcurrency.vue'),
  suspensible: false,
})
const PythonMemoryLeak = defineAsyncComponent({
  loader: () => import('./PythonMemoryLeak.vue'),
  suspensible: false,
})
const PythonTriage = defineAsyncComponent({
  loader: () => import('./PythonTriage.vue'),
  suspensible: false,
})
const ArchExplaining = defineAsyncComponent({
  loader: () => import('./ArchExplaining.vue'),
  suspensible: false,
})
const ConfigABDifference = defineAsyncComponent({
  loader: () => import('./ConfigABDifference.vue'),
  suspensible: false,
})
const K8sMigrationPlan = defineAsyncComponent({
  loader: () => import('./K8sMigrationPlan.vue'),
  suspensible: false,
})
const HaRefactorLayers = defineAsyncComponent({
  loader: () => import('./HaRefactorLayers.vue'),
  suspensible: false,
})
const MongoMemoryTriage = defineAsyncComponent({
  loader: () => import('./MongoMemoryTriage.vue'),
  suspensible: false,
})
const MongoReadConcern = defineAsyncComponent({
  loader: () => import('./MongoReadConcern.vue'),
  suspensible: false,
})
const MongoNotWritable = defineAsyncComponent({
  loader: () => import('./MongoNotWritable.vue'),
  suspensible: false,
})
const MongoChunkMigrate = defineAsyncComponent({
  loader: () => import('./MongoChunkMigrate.vue'),
  suspensible: false,
})
const VmIoPerformance = defineAsyncComponent({
  loader: () => import('./VmIoPerformance.vue'),
  suspensible: false,
})
const VmNetwork = defineAsyncComponent({
  loader: () => import('./VmNetwork.vue'),
  suspensible: false,
})
const VmHostSlow = defineAsyncComponent({
  loader: () => import('./VmHostSlow.vue'),
  suspensible: false,
})
const VmThrottle = defineAsyncComponent({
  loader: () => import('./VmThrottle.vue'),
  suspensible: false,
})
const ConfigCenterVsAnsible = defineAsyncComponent({
  loader: () => import('./ConfigCenterVsAnsible.vue'),
  suspensible: false,
})
const AutomationArchitecture = defineAsyncComponent({
  loader: () => import('./AutomationArchitecture.vue'),
  suspensible: false,
})
const AnsibleCopyVsTemplate = defineAsyncComponent({
  loader: () => import('./AnsibleCopyVsTemplate.vue'),
  suspensible: false,
})
const AnsibleImportVsInclude = defineAsyncComponent({
  loader: () => import('./AnsibleImportVsInclude.vue'),
  suspensible: false,
})
const Nginx502504 = defineAsyncComponent({
  loader: () => import('./Nginx502504.vue'),
  suspensible: false,
})
const NginxReloadRestart = defineAsyncComponent({
  loader: () => import('./NginxReloadRestart.vue'),
  suspensible: false,
})
const NginxRootAlias = defineAsyncComponent({
  loader: () => import('./NginxRootAlias.vue'),
  suspensible: false,
})
const NginxStreamVsHttp = defineAsyncComponent({
  loader: () => import('./NginxStreamVsHttp.vue'),
  suspensible: false,
})
const P99SpikeTriage = defineAsyncComponent({
  loader: () => import('./P99SpikeTriage.vue'),
  suspensible: false,
})
const K8sMetricsSources = defineAsyncComponent({
  loader: () => import('./K8sMetricsSources.vue'),
  suspensible: false,
})
const PrometheusStorage = defineAsyncComponent({
  loader: () => import('./PrometheusStorage.vue'),
  suspensible: false,
})
const IptablesDropReject = defineAsyncComponent({
  loader: () => import('./IptablesDropReject.vue'),
  suspensible: false,
})
const IptablesOrder = defineAsyncComponent({
  loader: () => import('./IptablesOrder.vue'),
  suspensible: false,
})
const SecGroupVsIptables = defineAsyncComponent({
  loader: () => import('./SecGroupVsIptables.vue'),
  suspensible: false,
})
const K8sNodeIptables = defineAsyncComponent({
  loader: () => import('./K8sNodeIptables.vue'),
  suspensible: false,
})
const LvsResponseIssue = defineAsyncComponent({
  loader: () => import('./LvsResponseIssue.vue'),
  suspensible: false,
})
const LvsRealIp = defineAsyncComponent({
  loader: () => import('./LvsRealIp.vue'),
  suspensible: false,
})
const LvsActiveStandby = defineAsyncComponent({
  loader: () => import('./LvsActiveStandby.vue'),
  suspensible: false,
})
const PartialUsersFail = defineAsyncComponent({
  loader: () => import('./PartialUsersFail.vue'),
  suspensible: false,
})
const LogicalVsPhysicalBackup = defineAsyncComponent({
  loader: () => import('./LogicalVsPhysicalBackup.vue'),
  suspensible: false,
})
const SnapshotVsClone = defineAsyncComponent({
  loader: () => import('./SnapshotVsClone.vue'),
  suspensible: false,
})
const IscsiVsNfs = defineAsyncComponent({
  loader: () => import('./IscsiVsNfs.vue'),
  suspensible: false,
})
const ArchiveVsBackup = defineAsyncComponent({
  loader: () => import('./ArchiveVsBackup.vue'),
  suspensible: false,
})
const LogHistoryMissing = defineAsyncComponent({
  loader: () => import('./LogHistoryMissing.vue'),
  suspensible: false,
})
const EsIndexPlanning = defineAsyncComponent({
  loader: () => import('./EsIndexPlanning.vue'),
  suspensible: false,
})
const LogAlertOptions = defineAsyncComponent({
  loader: () => import('./LogAlertOptions.vue'),
  suspensible: false,
})
const LogPlatformDesign = defineAsyncComponent({
  loader: () => import('./LogPlatformDesign.vue'),
  suspensible: false,
})
const CmsVsG1 = defineAsyncComponent({
  loader: () => import('./CmsVsG1.vue'),
  suspensible: false,
})
const JvmMemoryLeakTriage = defineAsyncComponent({
  loader: () => import('./JvmMemoryLeakTriage.vue'),
  suspensible: false,
})
const JvmToolsMap = defineAsyncComponent({
  loader: () => import('./JvmToolsMap.vue'),
  suspensible: false,
})
const TomcatSlowStart = defineAsyncComponent({
  loader: () => import('./TomcatSlowStart.vue'),
  suspensible: false,
})
const GitopsVsCicd = defineAsyncComponent({
  loader: () => import('./GitopsVsCicd.vue'),
  suspensible: false,
})
const TestLayersPipeline = defineAsyncComponent({
  loader: () => import('./TestLayersPipeline.vue'),
  suspensible: false,
})
const ArtifactRegistryPlan = defineAsyncComponent({
  loader: () => import('./ArtifactRegistryPlan.vue'),
  suspensible: false,
})
const ZeroDowntimeUpgrade = defineAsyncComponent({
  loader: () => import('./ZeroDowntimeUpgrade.vue'),
  suspensible: false,
})
const Utf8VsUtf8mb4 = defineAsyncComponent({
  loader: () => import('./Utf8VsUtf8mb4.vue'),
  suspensible: false,
})
const MysqlReplLag = defineAsyncComponent({
  loader: () => import('./MysqlReplLag.vue'),
  suspensible: false,
})
const SlowSqlTriage = defineAsyncComponent({
  loader: () => import('./SlowSqlTriage.vue'),
  suspensible: false,
})
const ZsetStructure = defineAsyncComponent({
  loader: () => import('./ZsetStructure.vue'),
  suspensible: false,
})
const ExpireVsEviction = defineAsyncComponent({
  loader: () => import('./ExpireVsEviction.vue'),
  suspensible: false,
})
const RedisPerfTriage = defineAsyncComponent({
  loader: () => import('./RedisPerfTriage.vue'),
  suspensible: false,
})
const ConnStateTriage = defineAsyncComponent({
  loader: () => import('./ConnStateTriage.vue'),
  suspensible: false,
})
const LimitLayers = defineAsyncComponent({
  loader: () => import('./LimitLayers.vue'),
  suspensible: false,
})
const LogrotateFlow = defineAsyncComponent({
  loader: () => import('./LogrotateFlow.vue'),
  suspensible: false,
})
const SystemdFailure = defineAsyncComponent({
  loader: () => import('./SystemdFailure.vue'),
  suspensible: false,
})
const ShellFileLock = defineAsyncComponent({
  loader: () => import('./ShellFileLock.vue'),
  suspensible: false,
})
const ShellDialects = defineAsyncComponent({
  loader: () => import('./ShellDialects.vue'),
  suspensible: false,
})
const PositionalParams = defineAsyncComponent({
  loader: () => import('./PositionalParams.vue'),
  suspensible: false,
})
const GrepSedAwk = defineAsyncComponent({
  loader: () => import('./GrepSedAwk.vue'),
  suspensible: false,
})
const RabbitAlarm = defineAsyncComponent({
  loader: () => import('./RabbitAlarm.vue'),
  suspensible: false,
})
const KafkaLeaderElection = defineAsyncComponent({
  loader: () => import('./KafkaLeaderElection.vue'),
  suspensible: false,
})
const MqCapacityPlanning = defineAsyncComponent({
  loader: () => import('./MqCapacityPlanning.vue'),
  suspensible: false,
})
const GitCloneSlow = defineAsyncComponent({
  loader: () => import('./GitCloneSlow.vue'),
  suspensible: false,
})
const GitlabCiStructure = defineAsyncComponent({
  loader: () => import('./GitlabCiStructure.vue'),
  suspensible: false,
})
const SubmoduleVsSubtree = defineAsyncComponent({
  loader: () => import('./SubmoduleVsSubtree.vue'),
  suspensible: false,
})
const PreventAccidentalDelete = defineAsyncComponent({
  loader: () => import('./PreventAccidentalDelete.vue'),
  suspensible: false,
})
const ReadReplicaAndHa = defineAsyncComponent({
  loader: () => import('./ReadReplicaAndHa.vue'),
  suspensible: false,
})
const DrTiers = defineAsyncComponent({
  loader: () => import('./DrTiers.vue'),
  suspensible: false,
})
const TracingConcepts = defineAsyncComponent({
  loader: () => import('./TracingConcepts.vue'),
  suspensible: false,
})
const CapacityPlanning = defineAsyncComponent({
  loader: () => import('./CapacityPlanning.vue'),
  suspensible: false,
})
const MonitorTriagePath = defineAsyncComponent({
  loader: () => import('./MonitorTriagePath.vue'),
  suspensible: false,
})
const DnsRecursiveIterative = defineAsyncComponent({
  loader: () => import('./DnsRecursiveIterative.vue'),
  suspensible: false,
})
const DnsServerFaults = defineAsyncComponent({
  loader: () => import('./DnsServerFaults.vue'),
  suspensible: false,
})
const NginxChangeFlow = defineAsyncComponent({
  loader: () => import('./NginxChangeFlow.vue'),
  suspensible: false,
})
const NginxAccessLog = defineAsyncComponent({
  loader: () => import('./NginxAccessLog.vue'),
  suspensible: false,
})
const MongoVsMysql = defineAsyncComponent({
  loader: () => import('./MongoVsMysql.vue'),
  suspensible: false,
})
const PythonDeps = defineAsyncComponent({
  loader: () => import('./PythonDeps.vue'),
  suspensible: false,
})
const PythonContainers = defineAsyncComponent({
  loader: () => import('./PythonContainers.vue'),
  suspensible: false,
})
const CrossDcSync = defineAsyncComponent({
  loader: () => import('./CrossDcSync.vue'),
  suspensible: false,
})
const AnsibleUnreachable = defineAsyncComponent({
  loader: () => import('./AnsibleUnreachable.vue'),
  suspensible: false,
})
const CronjobVsJob = defineAsyncComponent({
  loader: () => import('./CronjobVsJob.vue'),
  suspensible: false,
})
const SingleDomainSlow = defineAsyncComponent({
  loader: () => import('./SingleDomainSlow.vue'),
  suspensible: false,
})
const VirtualizationPlan = defineAsyncComponent({
  loader: () => import('./VirtualizationPlan.vue'),
  suspensible: false,
})
const MongoReplSetSetup = defineAsyncComponent({
  loader: () => import('./MongoReplSetSetup.vue'),
  suspensible: false,
})
const DataLifecycle = defineAsyncComponent({
  loader: () => import('./DataLifecycle.vue'),
  suspensible: false,
})
const VirtualizationCapacity = defineAsyncComponent({
  loader: () => import('./VirtualizationCapacity.vue'),
  suspensible: false,
})
const KibanaErrorSpike = defineAsyncComponent({
  loader: () => import('./KibanaErrorSpike.vue'),
  suspensible: false,
})
const OpsDevVsOps = defineAsyncComponent({
  loader: () => import('./OpsDevVsOps.vue'),
  suspensible: false,
})
const DnsResolutionChain = defineAsyncComponent({
  loader: () => import('./DnsResolutionChain.vue'),
  suspensible: false,
})
const CopyVsAdd = defineAsyncComponent({
  loader: () => import('./CopyVsAdd.vue'),
  suspensible: false,
})
const CpuSpikeIncident = defineAsyncComponent({
  loader: () => import('./CpuSpikeIncident.vue'),
  suspensible: false,
})
const CloudMigrationPlan = defineAsyncComponent({
  loader: () => import('./CloudMigrationPlan.vue'),
  suspensible: false,
})
const ArchEvolutionPlan = defineAsyncComponent({
  loader: () => import('./ArchEvolutionPlan.vue'),
  suspensible: false,
})
const PromotionLoadTest = defineAsyncComponent({
  loader: () => import('./PromotionLoadTest.vue'),
  suspensible: false,
})
const K8sWorkflow = defineAsyncComponent({
  loader: () => import('./K8sWorkflow.vue'),
  suspensible: false,
})
const PodCreateFlow = defineAsyncComponent({
  loader: () => import('./PodCreateFlow.vue'),
  suspensible: false,
})
const PodDeleteFlow = defineAsyncComponent({
  loader: () => import('./PodDeleteFlow.vue'),
  suspensible: false,
})
const K8sComponentHa = defineAsyncComponent({
  loader: () => import('./K8sComponentHa.vue'),
  suspensible: false,
})
const PodTypes = defineAsyncComponent({
  loader: () => import('./PodTypes.vue'),
  suspensible: false,
})
const KubeadmVsBinary = defineAsyncComponent({
  loader: () => import('./KubeadmVsBinary.vue'),
  suspensible: false,
})
const SentinelVsCluster = defineAsyncComponent({
  loader: () => import('./SentinelVsCluster.vue'),
  suspensible: false,
})
const RedisSlot = defineAsyncComponent({
  loader: () => import('./RedisSlot.vue'),
  suspensible: false,
})
const RabbitMessageLoss = defineAsyncComponent({
  loader: () => import('./RabbitMessageLoss.vue'),
  suspensible: false,
})
const UndeletePrinciple = defineAsyncComponent({
  loader: () => import('./UndeletePrinciple.vue'),
  suspensible: false,
})
const RestartPolicy = defineAsyncComponent({
  loader: () => import('./RestartPolicy.vue'),
  suspensible: false,
})
const ImagePullPolicy = defineAsyncComponent({
  loader: () => import('./ImagePullPolicy.vue'),
  suspensible: false,
})
const PvPvc = defineAsyncComponent({
  loader: () => import('./PvPvc.vue'),
  suspensible: false,
})
const DaemonsetTraits = defineAsyncComponent({
  loader: () => import('./DaemonsetTraits.vue'),
  suspensible: false,
})
const FlannelModes = defineAsyncComponent({
  loader: () => import('./FlannelModes.vue'),
  suspensible: false,
})
const K8sInstallSteps = defineAsyncComponent({
  loader: () => import('./K8sInstallSteps.vue'),
  suspensible: false,
})
const DeploymentYaml = defineAsyncComponent({
  loader: () => import('./DeploymentYaml.vue'),
  suspensible: false,
})
const PodNetworkTriage = defineAsyncComponent({
  loader: () => import('./PodNetworkTriage.vue'),
  suspensible: false,
})
const PodTriageSteps = defineAsyncComponent({
  loader: () => import('./PodTriageSteps.vue'),
  suspensible: false,
})
const NodeFailureTriage = defineAsyncComponent({
  loader: () => import('./NodeFailureTriage.vue'),
  suspensible: false,
})
const ServiceTypes = defineAsyncComponent({
  loader: () => import('./ServiceTypes.vue'),
  suspensible: false,
})
const KubeProxyMechanism = defineAsyncComponent({
  loader: () => import('./KubeProxyMechanism.vue'),
  suspensible: false,
})
const StatefulsetDeploy = defineAsyncComponent({
  loader: () => import('./StatefulsetDeploy.vue'),
  suspensible: false,
})
const AffinityTypes = defineAsyncComponent({
  loader: () => import('./AffinityTypes.vue'),
  suspensible: false,
})
const AutoRecoveryLayers = defineAsyncComponent({
  loader: () => import('./AutoRecoveryLayers.vue'),
  suspensible: false,
})
const NetworkPolicyMechanism = defineAsyncComponent({
  loader: () => import('./NetworkPolicyMechanism.vue'),
  suspensible: false,
})
const CanaryMethods = defineAsyncComponent({
  loader: () => import('./CanaryMethods.vue'),
  suspensible: false,
})
const EtcdCommands = defineAsyncComponent({
  loader: () => import('./EtcdCommands.vue'),
  suspensible: false,
})
const DockerImageOptimize = defineAsyncComponent({
  loader: () => import('./DockerImageOptimize.vue'),
  suspensible: false,
})
const DockerSecrets = defineAsyncComponent({
  loader: () => import('./DockerSecrets.vue'),
  suspensible: false,
})
const K8sComponents = defineAsyncComponent({
  loader: () => import('./K8sComponents.vue'),
  suspensible: false,
})
const DeploymentCreate = defineAsyncComponent({
  loader: () => import('./DeploymentCreate.vue'),
  suspensible: false,
})
const RollingUpdate = defineAsyncComponent({
  loader: () => import('./RollingUpdate.vue'),
  suspensible: false,
})
const ApiserverHa = defineAsyncComponent({
  loader: () => import('./ApiserverHa.vue'),
  suspensible: false,
})
const PvLifecycle = defineAsyncComponent({
  loader: () => import('./PvLifecycle.vue'),
  suspensible: false,
})
const FlannelVsCalico = defineAsyncComponent({
  loader: () => import('./FlannelVsCalico.vue'),
  suspensible: false,
})
const PodSchedulingMethods = defineAsyncComponent({
  loader: () => import('./PodSchedulingMethods.vue'),
  suspensible: false,
})
const FiveXxTriage = defineAsyncComponent({
  loader: () => import('./FiveXxTriage.vue'),
  suspensible: false,
})
const HpaMechanism = defineAsyncComponent({
  loader: () => import('./HpaMechanism.vue'),
  suspensible: false,
})
const DockerMonitoring = defineAsyncComponent({
  loader: () => import('./DockerMonitoring.vue'),
  suspensible: false,
})
const RedisDataTypes = defineAsyncComponent({
  loader: () => import('./RedisDataTypes.vue'),
  suspensible: false,
})
const DfVsLsblk = defineAsyncComponent({
  loader: () => import('./DfVsLsblk.vue'),
  suspensible: false,
})
const KafkaPartitionConsumer = defineAsyncComponent({
  loader: () => import('./KafkaPartitionConsumer.vue'),
  suspensible: false,
})
const PythonConcurrencyModes = defineAsyncComponent({
  loader: () => import('./PythonConcurrencyModes.vue'),
  suspensible: false,
})
const K8sSecurityLayers = defineAsyncComponent({
  loader: () => import('./K8sSecurityLayers.vue'),
  suspensible: false,
})
const LlmVsMl = defineAsyncComponent({
  loader: () => import('./LlmVsMl.vue'),
  suspensible: false,
})
const TokenBilling = defineAsyncComponent({
  loader: () => import('./TokenBilling.vue'),
  suspensible: false,
})
const RagPipeline = defineAsyncComponent({
  loader: () => import('./RagPipeline.vue'),
  suspensible: false,
})
const AgentLoop = defineAsyncComponent({
  loader: () => import('./AgentLoop.vue'),
  suspensible: false,
})
const HallucinationMitigation = defineAsyncComponent({
  loader: () => import('./HallucinationMitigation.vue'),
  suspensible: false,
})
const PromptPrinciples = defineAsyncComponent({
  loader: () => import('./PromptPrinciples.vue'),
  suspensible: false,
})
const TemperatureEffect = defineAsyncComponent({
  loader: () => import('./TemperatureEffect.vue'),
  suspensible: false,
})
const ContextWindowLimits = defineAsyncComponent({
  loader: () => import('./ContextWindowLimits.vue'),
  suspensible: false,
})
const FinetuneVsRag = defineAsyncComponent({
  loader: () => import('./FinetuneVsRag.vue'),
  suspensible: false,
})
const SftVsRlhf = defineAsyncComponent({
  loader: () => import('./SftVsRlhf.vue'),
  suspensible: false,
})
const LoraStructure = defineAsyncComponent({
  loader: () => import('./LoraStructure.vue'),
  suspensible: false,
})
const VectorEmbedding = defineAsyncComponent({
  loader: () => import('./VectorEmbedding.vue'),
  suspensible: false,
})
const TokenCostBreakdown = defineAsyncComponent({
  loader: () => import('./TokenCostBreakdown.vue'),
  suspensible: false,
})
const PromptInjectionDefense = defineAsyncComponent({
  loader: () => import('./PromptInjectionDefense.vue'),
  suspensible: false,
})
const DataMaskingFlow = defineAsyncComponent({
  loader: () => import('./DataMaskingFlow.vue'),
  suspensible: false,
})
const AiGatewayRoles = defineAsyncComponent({
  loader: () => import('./AiGatewayRoles.vue'),
  suspensible: false,
})
const AiDataSecurityLayers = defineAsyncComponent({
  loader: () => import('./AiDataSecurityLayers.vue'),
  suspensible: false,
})
const LlmObservabilityGap = defineAsyncComponent({
  loader: () => import('./LlmObservabilityGap.vue'),
  suspensible: false,
})
const LogAiAnalysisFlow = defineAsyncComponent({
  loader: () => import('./LogAiAnalysisFlow.vue'),
  suspensible: false,
})
const AiSlowTriage = defineAsyncComponent({
  loader: () => import('./AiSlowTriage.vue'),
  suspensible: false,
})
const LlmApiMonitoring = defineAsyncComponent({
  loader: () => import('./LlmApiMonitoring.vue'),
  suspensible: false,
})
const VllmArchitecture = defineAsyncComponent({
  loader: () => import('./VllmArchitecture.vue'),
  suspensible: false,
})
const VramComposition = defineAsyncComponent({
  loader: () => import('./VramComposition.vue'),
  suspensible: false,
})
const GpuVsCpu = defineAsyncComponent({
  loader: () => import('./GpuVsCpu.vue'),
  suspensible: false,
})
const LinuxBootFlow = defineAsyncComponent({
  loader: () => import('./LinuxBootFlow.vue'),
  suspensible: false,
})
const SudoPrivilege = defineAsyncComponent({
  loader: () => import('./SudoPrivilege.vue'),
  suspensible: false,
})
const AnsibleAgentless = defineAsyncComponent({
  loader: () => import('./AnsibleAgentless.vue'),
  suspensible: false,
})
const LinkInode = defineAsyncComponent({
  loader: () => import('./LinkInode.vue'),
  suspensible: false,
})
const OsiSevenLayers = defineAsyncComponent({
  loader: () => import('./OsiSevenLayers.vue'),
  suspensible: false,
})
const TcpipVsOsi = defineAsyncComponent({
  loader: () => import('./TcpipVsOsi.vue'),
  suspensible: false,
})
const NatWorkflow = defineAsyncComponent({
  loader: () => import('./NatWorkflow.vue'),
  suspensible: false,
})
const TcpStateMachine = defineAsyncComponent({
  loader: () => import('./TcpStateMachine.vue'),
  suspensible: false,
})
const KafkaArchitecture = defineAsyncComponent({
  loader: () => import('./KafkaArchitecture.vue'),
  suspensible: false,
})
const RabbitmqArchitecture = defineAsyncComponent({
  loader: () => import('./RabbitmqArchitecture.vue'),
  suspensible: false,
})
const KafkaComponents = defineAsyncComponent({
  loader: () => import('./KafkaComponents.vue'),
  suspensible: false,
})
const KafkaOrdering = defineAsyncComponent({
  loader: () => import('./KafkaOrdering.vue'),
  suspensible: false,
})
const HaArchitecture = defineAsyncComponent({
  loader: () => import('./HaArchitecture.vue'),
  suspensible: false,
})
const EventualConsistency = defineAsyncComponent({
  loader: () => import('./EventualConsistency.vue'),
  suspensible: false,
})
const DistributedLock = defineAsyncComponent({
  loader: () => import('./DistributedLock.vue'),
  suspensible: false,
})
const MultiactiveMultiRegion = defineAsyncComponent({
  loader: () => import('./MultiactiveMultiRegion.vue'),
  suspensible: false,
})
const LogTraceSystem = defineAsyncComponent({
  loader: () => import('./LogTraceSystem.vue'),
  suspensible: false,
})
const DbFailover = defineAsyncComponent({
  loader: () => import('./DbFailover.vue'),
  suspensible: false,
})
const DbChangeSafety = defineAsyncComponent({
  loader: () => import('./DbChangeSafety.vue'),
  suspensible: false,
})
const HealthCheckDesign = defineAsyncComponent({
  loader: () => import('./HealthCheckDesign.vue'),
  suspensible: false,
})
const NginxModules = defineAsyncComponent({
  loader: () => import('./NginxModules.vue'),
  suspensible: false,
})
const LvsThreeModes = defineAsyncComponent({
  loader: () => import('./LvsThreeModes.vue'),
  suspensible: false,
})
const RedisReplication = defineAsyncComponent({
  loader: () => import('./RedisReplication.vue'),
  suspensible: false,
})
const GatewayMigrationPhases = defineAsyncComponent({
  loader: () => import('./GatewayMigrationPhases.vue'),
  suspensible: false,
})
const GatewayRoutePriority = defineAsyncComponent({
  loader: () => import('./GatewayRoutePriority.vue'),
  suspensible: false,
})
const ShadowTrafficFlow = defineAsyncComponent({
  loader: () => import('./ShadowTrafficFlow.vue'),
  suspensible: false,
})
const IncidentResponseTimeline = defineAsyncComponent({
  loader: () => import('./IncidentResponseTimeline.vue'),
  suspensible: false,
})
const LogSurgeTriage = defineAsyncComponent({
  loader: () => import('./LogSurgeTriage.vue'),
  suspensible: false,
})
const LogTraceLinkage = defineAsyncComponent({
  loader: () => import('./LogTraceLinkage.vue'),
  suspensible: false,
})
const GatewayLatencyTradeoff = defineAsyncComponent({
  loader: () => import('./GatewayLatencyTradeoff.vue'),
  suspensible: false,
})
const IncidentResponseStages = defineAsyncComponent({
  loader: () => import('./IncidentResponseStages.vue'),
  suspensible: false,
})
const SreAdoptionLadder = defineAsyncComponent({
  loader: () => import('./SreAdoptionLadder.vue'),
  suspensible: false,
})
const StabilityInvestmentCase = defineAsyncComponent({
  loader: () => import('./StabilityInvestmentCase.vue'),
  suspensible: false,
})
const CrossTimezoneIncident = defineAsyncComponent({
  loader: () => import('./CrossTimezoneIncident.vue'),
  suspensible: false,
})
const BuildVsBuyDecision = defineAsyncComponent({
  loader: () => import('./BuildVsBuyDecision.vue'),
  suspensible: false,
})
const ObservabilityGovernance = defineAsyncComponent({
  loader: () => import('./ObservabilityGovernance.vue'),
  suspensible: false,
})
const ObservabilityPlatformTradeoffs = defineAsyncComponent({
  loader: () => import('./ObservabilityPlatformTradeoffs.vue'),
  suspensible: false,
})
const CapacityPlanningCalc = defineAsyncComponent({
  loader: () => import('./CapacityPlanningCalc.vue'),
  suspensible: false,
})
const LowImpactBugDecision = defineAsyncComponent({
  loader: () => import('./LowImpactBugDecision.vue'),
  suspensible: false,
})

export const FIGURES = {
  'idp-four-layers': IdpFourLayers,
  'platform-build-buy-tco': PlatformBuildBuyTco,
  'eaas-provision-flow': EaaSProvisionFlow,
  'platform-tenant-isolation': PlatformTenantIsolation,
  'platform-drift-governance': PlatformDriftGovernance,
  'platform-migration-dual-track': PlatformMigrationDualTrack,
  'registry-down-fallback': RegistryDownFallback,
  'discovery-reliability-factors': DiscoveryReliabilityFactors,
  'gateway-large-upload': GatewayLargeUpload,
  'proxy-selection-tree': ProxySelectionTree,
  'aiops-three-year-roadmap': AiopsThreeYearRoadmap,
  'es-yellow-red-triage': EsYellowRedTriage,
  'filebeat-at-least-once': FilebeatAtLeastOnce,
  'k8s-log-stdout-flow': K8sLogStdoutFlow,
  'kafka-retention-disk': KafkaRetentionDisk,
  'bastion-approval-recycle': BastionApprovalRecycle,
  'python-cron-cost': PythonCronCost,
  'open-vs-closed-model': OpenVsClosedModel,
  'inference-prefill-decode': InferenceBottleneckStages,
  'llm-cost-cache-routing': LlmCostCacheRouting,
  'llm-eval-regression': LlmEvalRegression,
  'go-json-pitfalls': GoJsonPitfalls,
  'go-build-internal-flow': GoBuildInternalFlow,
  'go-k8s-resource-tuning': GoK8sResourcesTuning,
  'go-init-order': GoInitOrder,
  'cicd-release-flow': CicdReleaseFlow,
  'k8s-upgrade-migration': K8sUpgradeMigration,
  'hpa-lag-triage': HpaLagTriage,
  'semver-vs-commit-hash': SemverVsCommitHash,
  'major-upgrade-shadow': MajorUpgradeShadow,
  'cicd-concepts-toolchain': CicdConceptsToolchain,
  'mr-quality-gates': MrQualityGates,
  'ci-runner-elastic-pool': CiRunnerElasticPool,
  'terraform-state-lock': TerraformStateLock,
  'ansible-vault-key': AnsibleVaultKeyFlow,
  'config-mgmt-selection': ConfigMgmtSelection,
  'proc-memory-growth-triage': ProcMemoryGrowthTriage,
  'disk-io-triage': DiskIoTriage,
  'free-used-vs-available': FreeUsedVsAvailable,
  'nginx-error-log-keys': NginxErrorLogKeys,
  'nginx-request-phases': NginxRequestPhases,
  'vlan-same-cross': VlanSameCross,
  'egress-bandwidth-impact': EgressBandwidthImpact,
  'grafana-role-practices': GrafanaRolePractices,
  'log-scan-structure': LogScanStructure,
  'vector-db-selection-framework': VectorDbSelectionFramework,
  'elk-to-ch-loki': ElkToChLoki,
  'db-selection-flow': DbSelectionFlow,
  'db-stack-convergence': DbStackConvergence,
  'data-archiving-flow': DataArchivingFlow,
  'mysql-sql-execution': MysqlSqlExecution,
  'sharding-strategies': ShardingStrategies,
  'redis-sentinel-failover': RedisSentinelFailover,
  'pg-disk-surge-triage': PgDiskSurgeTriage,
  'oracle-plan-tools': OraclePlanTools,
  'sqlserver-max-memory': SqlserverMaxMemory,
  'mongodb-cold-hot-tier': MongodbColdHotTier,
  'jvm-cpu-high-chain': JvmCpuHighChain,
  'jvm-oom-triage': JvmOomTriage,
  'jvm-deadlock-detect': JvmDeadlockDetect,
  'jvm-gc-algorithms': JvmGcAlgorithms,
  'escape-analysis-effects': EscapeAnalysisEffects,
  'tomcat-maxthreads-calc': TomcatMaxthreadsCalc,
  'service-down-triage': ServiceDownTriage,
  'service-slow-triage': ServiceSlowTriage,
  'cascade-failure-defense': CascadeFailureDefense,
  'traffic-drop-triage': TrafficDropTriage,
  'snapshot-not-backup': SnapshotNotBackup,
  'host-failure-recovery': HostFailureRecovery,
  'p2v-v2v-pitfalls': P2vV2vPitfalls,
  'vm-cpu-overcommit-ratio': VmCpuOvercommitRatio,
  'disk-slow-low-util': DiskSlowLowUtil,
  'backup-media-cost': BackupMediaCost,
  'cloud-backup-gaps': CloudBackupGaps,
  'cloud-cost-hidden-items': CloudCostHiddenItems,
  'autoscaling-shrink-flow': AutoscalingShrinkFlow,
  'region-failure-decision': RegionFailureDecision,
  'cloud-db-selection': CloudDbSelection,
  'cloud-migration-phases': CloudMigrationPhases,
  'vpc-why-and-components': VpcWhyAndComponents,
  'db-cloud-sync-phases': DbCloudSyncPhases,
  'db-online-migration': DbOnlineMigration,
  'db-arch-design-order': DbArchDesignOrder,
  'multi-db-skill-reuse': MultiDbSkillReuse,
  'seckill-funnel': SeckillFunnel,
  'perf-optimize-loop': PerfOptimizeLoop,
  'thin-provisioning-risk': ThinProvisioningRisk,
  'az-failure-survival': AzFailureSurvival,
  'gateway-capacity-math': GatewayCapacityMath,
  'aiops-eval-framework': AIOpsEvalFramework,
  'anomaly-by-metric-shape': AnomalyByMetricShape,
  'log-intelligence-pipeline': LogIntelligencePipeline,
  'rca-three-level-funnel': RcaThreeLevelFunnel,
  'llm-assistant-capability-levels': LlmAssistantCapabilityLevels,
  'auto-remediation-flow': AutoRemediationFlow,
  'go-timeout-triage': GoTimeoutTriage,
  'go-high-latency-low-cpu': GoHighLatencyLowCpu,
  'go-maxprocs-container': GoMaxprocsContainer,
  'go-observe-three-layers': GoObserveThreeLayers,
  'go-log-design': GoLogDesign,
  'pg-vacuum-mvcc': PgVacuumMvcc,
  'pg-mysql-two-roots': PgMysqlTwoRoots,
  'ob-paxos-replica': ObPaxosReplica,
  'lsm-compaction': LsmCompaction,
  'ob-vs-tidb-scale': ObVsTidbScale,
  'oracle-rac-cache-fusion': OracleRacCacheFusion,
  'oracle-dg-protection-modes': OracleDgProtectionModes,
  'sqlserver-clustered-vs-non': SqlserverClusteredVsNon,
  'mvcc-pg-vs-mysql': MvccPgVsMysql,
  'vector-index-ann-types': VectorIndexAnnTypes,
  'dns-resolve': DnsResolve,
  'dns-record-types': DnsRecordTypes,
  'iptables-chain-flow': IptablesChainFlow,
  'nginx-location-match': NginxLocationMatch,
  'nginx-proxy-pass': NginxProxyPass,
  'raid-levels': RaidLevels,
  'backup-321': Backup321,
  'mysql-replication-flow': MysqlReplicationFlow,
  'es-shard-replica': EsShardReplica,
  'multi-az-arch': MultiAzArch,
  'k8s-rolling-update': K8sRollingUpdate,
  'tcp-handshake': TcpHandshake,
  'lvs-modes': LvsModes,
  'redis-persistence': RedisPersistence,
  'monitor-layers': MonitorLayers,
  'container-vs-vm': ContainerVsVm,
  'cpu-bottleneck-tree': CpuBottleneckTree,
  'jvm-memory-areas': JvmMemoryAreas,
  'mq-delivery': MqDelivery,
  'mongo-replica-shard': MongoReplicaShard,
  'deploy-strategies': DeployStrategies,
  'git-areas': GitAreas,
  'shell-safety': ShellSafety,
  'bastion-access': BastionAccess,
  'automation-flow': AutomationFlow,
  'vm-cpu-overcommit': VmCpuOvercommit,
  'incident-flow': IncidentFlow,
  'slow-service-layers': SlowServiceLayers,
  'deploy-incident-triage': DeployIncidentTriage,
  'http-status-groups': HttpStatusGroups,
  'mysql-index-lookup': MysqlIndexLookup,
  'docker-layers': DockerLayers,
  'cache-problems': CacheProblems,
  'alert-funnel': AlertFunnel,
  'wait-not-compute-tree': WaitNotComputeTree,
  'half-users-dimensions': HalfUsersDimensions,
  'dual-active-phases': DualActivePhases,
  'hourly-spike-triage': HourlySpikeTriage,
  'intermittent-issue-strategy': IntermittentIssueStrategy,
  'redis-timeout-paths': RedisTimeoutPaths,
  'midnight-cpu-surge': MidnightCpuSurge,
  'replication-lag-triage': ReplicationLagTriage,
  'fixed-time-slowness': FixedTimeSlowness,
  'multi-region-layers': MultiRegionLayers,
  'config-drift-decision': ConfigDriftDecision,
  'code-vs-env-bisect': CodeVsEnvBisect,
  'memory-growth-decision': MemoryGrowthDecision,
  'restart-triggers': RestartTriggers,
  'disk-full-safe-triage': DiskFullSafeTriage,
  'microservice-observability': MicroserviceObservability,
  'alert-fatigue-triage': AlertFatigueTriage,
  'monitor-blind-spots': MonitorBlindSpots,
  'env-parity-gap': EnvParityGap,
  'zombie-vs-orphan': ZombieVsOrphan,
  'inode-vs-block': InodeVsBlock,
  'nice-priority-levels': NicePriorityLevels,
  'flow-vs-congestion': FlowVsCongestion,
  'http-code-triage': HttpCodeTriage,
  'curl-layers': CurlLayers,
  'object-vs-filesystem': ObjectVsFileSystem,
  'live-migration-phases': LiveMigrationPhases,
  'mq-comparison': MqComparison,
  'kafka-isr-mechanism': KafkaIsrMechanism,
  'es-thread-pool-triage': EsThreadPoolTriage,
  'prometheus-scaling': PrometheusScaling,
  'mongo-oplog-flow': MongoOplogFlow,
  'wired-tiger-mechanisms': WiredTigerMechanisms,
  'redis-memory-metrics': RedisMemoryMetrics,
  'redis-failover-triage': RedisFailoverTriage,
  'k8s-workload-types': K8sWorkloadTypes,
  'k8s-not-ready-layers': K8sNotReadyLayers,
  'ci-pipeline-stages': CiPipelineStages,
  'test-pyramid': TestPyramid,
  'git-branch-strategies': GitBranchStrategies,
  'rollout-strategies': RolloutStrategies,
  'pipeline-exit-code': PipelineExitCode,
  'xargs-safe-usage': XargsSafeUsage,
  'hardening-checklist': HardeningChecklist,
  'incident-response-order': IncidentResponseOrder,
  'iptables-policy-vs-rule': IptablesPolicyVsRule,
  'lvs-forward-modes': LvsForwardModes,
  'terraform-vs-ansible': TerraformVsAnsible,
  'mysql-isolation-levels': MysqlIsolationLevels,
  'rds-ha-comparison': RdsHaComparison,
  'jvm-oom-types': JvmOomTypes,
  'merge-vs-rebase': MergeVsRebase,
  'gitlab-components': GitlabComponents,
  'es-query-vs-filter': EsQueryVsFilter,
  'vm-disk-formats': VmDiskFormats,
  'nginx-vs-apache-model': NginxVsApacheModel,
  'time-wait-reason': TimeWaitReason,
  'url-to-render': UrlToRender,
  'redis-arch-evolution': RedisArchEvolution,
  'k8s-probes': K8sProbes,
  'k8s-service-types': K8sServiceTypes,
  'crash-loop-triage': CrashLoopTriage,
  'prometheus-metric-types': PrometheusMetricTypes,
  'nginx-timing-split': NginxTimingSplit,
  'b-plus-tree-reason': BPlusTreeReason,
  'leftmost-prefix': LeftmostPrefix,
  'explain-fields': ExplainFields,
  'k8s-resources-qos': K8sResourcesQos,
  'lvs-three-layers': LvsThreeLayers,
  'vpc-layers': VpcLayers,
  'es-shard-design': EsShardDesign,
  'dns-failure-layers': DnsFailureLayers,
  'dns-ndots-search': DnsNdotsSearch,
  'multi-a-records': MultiARecords,
  'conntrack-full': ConntrackFull,
  'firewalld-vs-iptables': FirewalldVsIptables,
  'tomcat-request-flow': TomcatRequestFlow,
  'cpu-100-locate': Cpu100Locate,
  'ansible-var-priority': AnsibleVarPriority,
  'shell-quotes': ShellQuotes,
  'least-privilege-layers': LeastPrivilegeLayers,
  'tls-cert-lifecycle': TlsCertLifecycle,
  'rsync-incremental': RsyncIncremental,
  'ceph-components': CephComponents,
  'kvm-vs-xen-vmware': KvmVsXenVmware,
  'lvs-scheduling': LvsScheduling,
  'git-stash': GitStash,
  'tcpdump-connect-fail': TcpdumpConnectFail,
  'rate-vs-irate': RateVsIrate,
  'observability-pillars': ObservabilityPillars,
  'mongo-esr-principle': MongoEsrPrinciple,
  'mongo-deploy-modes': MongoDeployModes,
  'slo-error-budget': SloErrorBudget,
  'oncall-response-flow': OncallResponseFlow,
  'tcp-vs-udp': TcpVsUdp,
  'https-tls-handshake': HttpsTlsHandshake,
  'http-cache-levels': HttpCacheLevels,
  'cdn-principles': CdnPrinciples,
  'keepalive-vs-heartbeat': KeepaliveVsHeartbeat,
  'ss-vs-netstat': SsVsNetstat,
  'traceroute-vs-mtr': TracerouteVsMtr,
  'cross-dc-network': CrossDcNetwork,
  'ping-fail-triage': PingFailTriage,
  'backup-vs-dr': BackupVsDr,
  'backup-design-elements': BackupDesignElements,
  'storage-active-active': StorageActiveActive,
  'hot-cold-tiering': HotColdTiering,
  'es-ilm-stages': EsIlmStages,
  'loki-vs-elk': LokiVsElk,
  'es-oom-triage': EsOomTriage,
  'log-trace-correlation': LogTraceCorrelation,
  'shell-operators': ShellOperators,
  'background-run-modes': BackgroundRunModes,
  'shell-test-syntax': ShellTestSytax,
  'find-exec-vs-xargs': FindExecVsXargs,
  'zero-trust-vs-perimeter': ZeroTrustVsPerimeter,
  'kube-proxy-modes': KubeProxyModes,
  'node-maintenance-flow': NodeMaintenanceFlow,
  'pod-evicted-triage': PodEvictedTriage,
  'configmap-vs-secret': ConfigMapVsSecret,
  'mq-backlog-triage': MqBacklogTriage,
  'mq-ordering-guarantee': MqOrderingGuarantee,
  'mq-broadcast-vs-cluster': MqBroadcastVsCluster,
  'kafka-partition-planning': KafkaPartitionPlanning,
  'cloud-service-models': CloudServiceModels,
  'slb-vs-alb': SlbVsAlb,
  'cross-vpc-connect': CrossVpcConnect,
  'cloud-latency-triage': CloudLatencyTriage,
  'metric-cardinality': MetricCardinality,
  'process-states': ProcessStates,
  'boot-flow': BootFlow,
  'linux-signals': Signals,
  'selinux-modes': SelinuxModes,
  'audit-replay': AuditReplay,
  'suspicious-account-triage': SuspiciousAccountTriage,
  'secret-management': SecretManagement,
  'sql-injection': SqlInjection,
  'python-gil': PythonGil,
  'python-concurrency': PythonConcurrency,
  'python-memory-leak': PythonMemoryLeak,
  'python-triage': PythonTriage,
  'arch-explaining': ArchExplaining,
  'config-ab-difference': ConfigABDifference,
  'k8s-migration-plan': K8sMigrationPlan,
  'ha-refactor-layers': HaRefactorLayers,
  'mongo-memory-triage': MongoMemoryTriage,
  'mongo-read-concern': MongoReadConcern,
  'mongo-not-writable': MongoNotWritable,
  'mongo-chunk-migrate': MongoChunkMigrate,
  'vm-io-performance': VmIoPerformance,
  'vm-network': VmNetwork,
  'vm-host-slow': VmHostSlow,
  'vm-throttle': VmThrottle,
  'config-center-vs-ansible': ConfigCenterVsAnsible,
  'automation-architecture': AutomationArchitecture,
  'ansible-copy-vs-template': AnsibleCopyVsTemplate,
  'ansible-import-vs-include': AnsibleImportVsInclude,
  'nginx-502-504': Nginx502504,
  'nginx-reload-vs-restart': NginxReloadRestart,
  'nginx-root-vs-alias': NginxRootAlias,
  'nginx-stream-vs-http': NginxStreamVsHttp,
  'p99-spike-triage': P99SpikeTriage,
  'k8s-metrics-sources': K8sMetricsSources,
  'prometheus-storage': PrometheusStorage,
  'iptables-drop-vs-reject': IptablesDropReject,
  'iptables-rule-order': IptablesOrder,
  'security-group-vs-iptables': SecGroupVsIptables,
  'k8s-node-iptables': K8sNodeIptables,
  'lvs-response-issue': LvsResponseIssue,
  'lvs-real-ip': LvsRealIp,
  'lvs-active-vs-active-active': LvsActiveStandby,
  'partial-users-fail': PartialUsersFail,
  'logical-vs-physical-backup': LogicalVsPhysicalBackup,
  'snapshot-vs-clone': SnapshotVsClone,
  'iscsi-vs-nfs': IscsiVsNfs,
  'archive-vs-backup': ArchiveVsBackup,
  'log-history-missing': LogHistoryMissing,
  'es-index-planning': EsIndexPlanning,
  'log-alert-options': LogAlertOptions,
  'log-platform-design': LogPlatformDesign,
  'cms-vs-g1': CmsVsG1,
  'jvm-memory-leak-triage': JvmMemoryLeakTriage,
  'jvm-tools-map': JvmToolsMap,
  'tomcat-slow-start': TomcatSlowStart,
  'gitops-vs-cicd': GitopsVsCicd,
  'test-layers-pipeline': TestLayersPipeline,
  'artifact-registry-plan': ArtifactRegistryPlan,
  'zero-downtime-upgrade': ZeroDowntimeUpgrade,
  'utf8-vs-utf8mb4': Utf8VsUtf8mb4,
  'mysql-repl-lag': MysqlReplLag,
  'slow-sql-triage': SlowSqlTriage,
  'zset-structure': ZsetStructure,
  'expire-vs-eviction': ExpireVsEviction,
  'redis-perf-triage': RedisPerfTriage,
  'conn-state-triage': ConnStateTriage,
  'limit-layers': LimitLayers,
  'logrotate-flow': LogrotateFlow,
  'systemd-failure': SystemdFailure,
  'shell-file-lock': ShellFileLock,
  'shell-dialects': ShellDialects,
  'positional-params': PositionalParams,
  'grep-sed-awk': GrepSedAwk,
  'rabbit-alarm': RabbitAlarm,
  'kafka-leader-election': KafkaLeaderElection,
  'mq-capacity-planning': MqCapacityPlanning,
  'git-clone-slow': GitCloneSlow,
  'gitlab-ci-structure': GitlabCiStructure,
  'submodule-vs-subtree': SubmoduleVsSubtree,
  'prevent-accidental-delete': PreventAccidentalDelete,
  'read-replica-and-ha': ReadReplicaAndHa,
  'dr-tiers': DrTiers,
  'tracing-concepts': TracingConcepts,
  'capacity-planning': CapacityPlanning,
  'monitor-triage-path': MonitorTriagePath,
  'dns-recursive-vs-iterative': DnsRecursiveIterative,
  'dns-server-faults': DnsServerFaults,
  'nginx-change-flow': NginxChangeFlow,
  'nginx-access-log': NginxAccessLog,
  'mongo-vs-mysql': MongoVsMysql,
  'python-deps': PythonDeps,
  'python-containers': PythonContainers,
  'cross-dc-sync': CrossDcSync,
  'ansible-unreachable': AnsibleUnreachable,
  'cronjob-vs-job': CronjobVsJob,
  'single-domain-slow': SingleDomainSlow,
  'virtualization-plan': VirtualizationPlan,
  'mongo-replset-setup': MongoReplSetSetup,
  'data-lifecycle': DataLifecycle,
  'virtualization-capacity': VirtualizationCapacity,
  'kibana-error-spike': KibanaErrorSpike,
  'opsdev-vs-ops': OpsDevVsOps,
  'dns-resolution-chain': DnsResolutionChain,
  'copy-vs-add': CopyVsAdd,
  'cpu-spike-incident': CpuSpikeIncident,
  'cloud-migration-plan': CloudMigrationPlan,
  'arch-evolution-plan': ArchEvolutionPlan,
  'promotion-load-test': PromotionLoadTest,
  'k8s-workflow': K8sWorkflow,
  'pod-create-flow': PodCreateFlow,
  'pod-delete-flow': PodDeleteFlow,
  'k8s-component-ha': K8sComponentHa,
  'pod-types': PodTypes,
  'kubeadm-vs-binary': KubeadmVsBinary,
  'sentinel-vs-cluster': SentinelVsCluster,
  'redis-slot': RedisSlot,
  'rabbit-message-loss': RabbitMessageLoss,
  'undelete-principle': UndeletePrinciple,
  'restart-policy': RestartPolicy,
  'image-pull-policy': ImagePullPolicy,
  'pv-and-pvc': PvPvc,
  'daemonset-traits': DaemonsetTraits,
  'flannel-modes': FlannelModes,
  'k8s-install-steps': K8sInstallSteps,
  'deployment-yaml': DeploymentYaml,
  'pod-network-triage': PodNetworkTriage,
  'pod-triage-steps': PodTriageSteps,
  'node-failure-triage': NodeFailureTriage,
  'service-types': ServiceTypes,
  'kube-proxy-mechanism': KubeProxyMechanism,
  'statefulset-deploy': StatefulsetDeploy,
  'affinity-types': AffinityTypes,
  'auto-recovery-layers': AutoRecoveryLayers,
  'network-policy-mechanism': NetworkPolicyMechanism,
  'canary-methods': CanaryMethods,
  'etcd-commands': EtcdCommands,
  'docker-image-optimize': DockerImageOptimize,
  'docker-secrets': DockerSecrets,
  'k8s-components': K8sComponents,
  'deployment-create': DeploymentCreate,
  'rolling-update': RollingUpdate,
  'apiserver-ha': ApiserverHa,
  'pv-lifecycle': PvLifecycle,
  'flannel-vs-calico': FlannelVsCalico,
  'pod-scheduling-methods': PodSchedulingMethods,
  'five-xx-triage': FiveXxTriage,
  'hpa-mechanism': HpaMechanism,
  'docker-monitoring': DockerMonitoring,
  'redis-data-types': RedisDataTypes,
  'df-vs-lsblk': DfVsLsblk,
  'kafka-partition-consumer': KafkaPartitionConsumer,
  'python-concurrency-modes': PythonConcurrencyModes,
  'k8s-security-layers': K8sSecurityLayers,
  'llm-vs-ml': LlmVsMl,
  'token-billing': TokenBilling,
  'rag-pipeline': RagPipeline,
  'agent-loop': AgentLoop,
  'hallucination-mitigation': HallucinationMitigation,
  'prompt-principles': PromptPrinciples,
  'temperature-effect': TemperatureEffect,
  'context-window-limits': ContextWindowLimits,
  'finetune-vs-rag': FinetuneVsRag,
  'sft-vs-rlhf': SftVsRlhf,
  'lora-structure': LoraStructure,
  'vector-embedding': VectorEmbedding,
  'token-cost-breakdown': TokenCostBreakdown,
  'prompt-injection-defense': PromptInjectionDefense,
  'data-masking-flow': DataMaskingFlow,
  'ai-gateway-roles': AiGatewayRoles,
  'ai-data-security-layers': AiDataSecurityLayers,
  'llm-observability-gap': LlmObservabilityGap,
  'log-ai-analysis-flow': LogAiAnalysisFlow,
  'ai-slow-triage': AiSlowTriage,
  'llm-api-monitoring': LlmApiMonitoring,
  'vllm-architecture': VllmArchitecture,
  'vram-composition': VramComposition,
  'gpu-vs-cpu': GpuVsCpu,
  'linux-boot-flow': LinuxBootFlow,
  'sudo-privilege': SudoPrivilege,
  'ansible-agentless': AnsibleAgentless,
  'link-inode': LinkInode,
  'osi-seven-layers': OsiSevenLayers,
  'tcpip-vs-osi': TcpipVsOsi,
  'nat-workflow': NatWorkflow,
  'tcp-state-machine': TcpStateMachine,
  'kafka-architecture': KafkaArchitecture,
  'rabbitmq-architecture': RabbitmqArchitecture,
  'kafka-components': KafkaComponents,
  'kafka-ordering': KafkaOrdering,
  'ha-architecture': HaArchitecture,
  'eventual-consistency': EventualConsistency,
  'distributed-lock': DistributedLock,
  'multiactive-multi-region': MultiactiveMultiRegion,
  'log-trace-system': LogTraceSystem,
  'db-failover': DbFailover,
  'db-change-safety': DbChangeSafety,
  'health-check-design': HealthCheckDesign,
  'nginx-modules': NginxModules,
  'lvs-three-modes': LvsThreeModes,
  'redis-replication': RedisReplication,
  'gateway-migration-phases': GatewayMigrationPhases,
  'gateway-route-priority': GatewayRoutePriority,
  'shadow-traffic-flow': ShadowTrafficFlow,
  'incident-response-timeline': IncidentResponseTimeline,
  'log-surge-triage': LogSurgeTriage,
  'log-trace-linkage': LogTraceLinkage,
  'gateway-latency-tradeoff': GatewayLatencyTradeoff,
  'incident-response-stages': IncidentResponseStages,
  'sre-adoption-ladder': SreAdoptionLadder,
  'stability-investment-case': StabilityInvestmentCase,
  'cross-timezone-incident': CrossTimezoneIncident,
  'build-vs-buy-decision': BuildVsBuyDecision,
  'observability-governance': ObservabilityGovernance,
  'observability-platform-tradeoffs': ObservabilityPlatformTradeoffs,
  'capacity-planning-calc': CapacityPlanningCalc,
  'low-impact-bug-decision': LowImpactBugDecision,
}

/**
 * 按 id 取组件。
 *
 * 返回的是 `defineAsyncComponent` 包出来的**组件定义**，不是实例；
 * 调用方直接 `<component :is="comp" />` 即可，加载与占位由 Vue 负责。
 *
 * @param {string} id
 * @returns {object|null} 未注册返回 null（调用方应回退成纯文本标记）
 */
export function getFigure(id) {
  return FIGURES[id] || null
}
