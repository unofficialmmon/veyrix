---
name: spring-quartz
description: Configure, write and review Quartz scheduling in Spring Boot 3.5 (and 4.x) apps that use spring-boot-starter-quartz. Covers auto-configuration, QuartzJobBean jobs, JDBC job store, clustering, misfires and launching Spring Batch jobs. Use when adding or changing Quartz jobs, triggers, spring.quartz.* properties, QRTZ_ tables or cluster settings, or when choosing between @Scheduled and Quartz.
---

# Spring Boot + Quartz

Baseline: Spring Boot 3.5 manages Quartz 2.5.2, Spring Framework 6.2 and Spring Batch 5.2.
Boot 4.x also manages Quartz 2.5.2 (see section 11). Check the build file for actual versions.

## 1. Quartz or @Scheduled

- `@Scheduled` runs on the local `TaskScheduler`. Without virtual threads, Boot's
  `ThreadPoolTaskScheduler` uses one thread by default (`spring.task.scheduling.pool.size`).
  The Spring Framework reference documents no persistence, cluster coordination or misfire
  handling for `@Scheduled`.
- Quartz with the JDBC store keeps jobs, triggers and calendars in the database, fires each
  trigger on exactly one node of a cluster, and applies misfire instructions.
- Choose Quartz when schedules must survive restarts, run once across several instances, or
  need explicit misfire behavior. Otherwise `@Scheduled` is simpler.

## 2. What Boot auto-configures

- A `Scheduler` through `SchedulerFactoryBean`. Every `JobDetail`, `Trigger` and Quartz
  `Calendar` bean is registered with it (calendars under their bean names).
- Customize with `spring.quartz.*`, raw Quartz keys under `spring.quartz.properties.*`, and
  `SchedulerFactoryBeanCustomizer` beans. An application `Executor` bean is NOT used by
  Quartz; size the pool with Quartz properties or a customizer.
- Your own `SchedulerFactoryBean` bean replaces the auto-configured one.
- All properties: [references/properties.md](references/properties.md).

## 3. Write a job

Quartz creates a new job instance per execution; only the `JobDetail` is shared. Keep the
job thin and put logic in a Spring bean.

```java
@DisallowConcurrentExecution
public class DailyReportJob extends QuartzJobBean {

    private ReportService reportService; // Spring bean
    private String region;               // JobDataMap entry "region"

    @Autowired
    public void setReportService(ReportService reportService) { this.reportService = reportService; }

    public void setRegion(String region) { this.region = region; }

    @Override
    protected void executeInternal(JobExecutionContext context) throws JobExecutionException {
        try {
            reportService.generate(region, context.getScheduledFireTime().toInstant());
        } catch (RuntimeException ex) {
            throw new JobExecutionException(ex, false); // false = do not refire immediately
        }
    }
}
```

- Do not annotate job classes with `@Component`.
- JobDataMap entries bind to matching setters. The merged map is used (trigger values
  override job values). Unknown keys are ignored.
- Inject beans with `@Autowired` setters/fields or a single public constructor. Boot's job
  factory uses `AutowireCapableBeanFactory.createBean(Class)`, which populates annotated
  members. The Boot reference example shows an un-annotated bean setter; do not rely on it.
- `execute` may throw only `JobExecutionException`. Wrap other exceptions.
- A JDBC store serializes the JobDataMap. Store strings and primitives only;
  `org.quartz.jobStore.useProperties=true` enforces strings.
- `@DisallowConcurrentExecution`: one execution per `JobDetail` at a time.
- `@PersistJobDataAfterExecution`: saves the `JobDetail` JobDataMap after a successful run.
  Write to `context.getJobDetail().getJobDataMap()`; the merged map is not persisted. Use it
  together with `@DisallowConcurrentExecution`.

## 4. Register JobDetail and Trigger beans

```java
@Configuration(proxyBeanMethods = false)
class ReportSchedulingConfig {

    @Bean
    JobDetail dailyReportJob() {
        return JobBuilder.newJob(DailyReportJob.class)
                .withIdentity("dailyReport", "reports")
                .usingJobData("region", "kr")
                .storeDurably()    // required for a standalone JobDetail bean
                .requestRecovery() // re-run after a hard crash (persistent store)
                .build();
    }

    @Bean
    Trigger dailyReportTrigger() {
        return TriggerBuilder.newTrigger()
                .forJob("dailyReport", "reports")
                .withIdentity("dailyReportTrigger", "reports")
                .withSchedule(CronScheduleBuilder.cronSchedule("0 0 2 * * ?")
                        .inTimeZone(TimeZone.getTimeZone("Asia/Seoul"))
                        .withMisfireHandlingInstructionDoNothing())
                .build();
    }
}
```

- Spring adds each `JobDetail` bean with `Scheduler.addJob(jobDetail, true)`, which throws
  for a non-durable job. Non-durable jobs are also deleted when no trigger references them.
- Use explicit identities. The JDBC store matches existing rows by key.

## 5. Job store and schema

```properties
spring.quartz.job-store-type=jdbc
spring.quartz.jdbc.initialize-schema=never
spring.quartz.properties.org.quartz.jobStore.driverDelegateClass=org.quartz.impl.jdbcjobstore.PostgreSQLDelegate
```

- Default store is `memory`: all scheduling data is lost when the app stops.
- `jdbc` needs a `DataSource` bean. Boot passes it to `SchedulerFactoryBean.setDataSource`,
  which uses Spring's `LocalDataSourceJobStore`. Do NOT set `org.quartz.jobStore.class` or
  `org.quartz.jobStore.dataSource`.
- `initialize-schema`: `always`, `embedded` (default) or `never`. The standard scripts DROP
  the tables first, so `always` deletes all triggers on every restart. Create the tables
  once from the official `org/quartz/impl/jdbcjobstore/tables_postgres.sql` (in the quartz
  jar), for example via your migration tool, and keep `never`.
- `spring.quartz.jdbc.schema` selects a custom script. Table prefix:
  `org.quartz.jobStore.tablePrefix` (default `QRTZ_`).
- Annotate a `DataSource` `@Bean` with `@QuartzDataSource` or a `TransactionManager` `@Bean`
  with `@QuartzTransactionManager` to give Quartz its own. The Quartz data source is used
  for the scheduler and for schema initialization.
- With a persistent store, call the `Scheduler` API inside Spring-managed transactions.

## 6. Code changes vs persisted jobs

- `spring.quartz.overwrite-existing-jobs=false` (default) keeps jobs and triggers already in
  the store. A changed cron or JobDataMap in code is NOT applied.
- `true` makes Spring replace stored jobs and reschedule stored triggers on startup.
- Removing a bean does not delete its rows. Unschedule or delete it with the `Scheduler`.

## 7. Clustering and threads

```properties
spring.quartz.properties.org.quartz.scheduler.instanceId=AUTO
spring.quartz.properties.org.quartz.jobStore.isClustered=true
spring.quartz.properties.org.quartz.threadPool.threadCount=10
```

- Clustering needs the JDBC store; all nodes share the tables. `isClustered=true` is
  mandatory whenever several instances use the same tables.
- Same scheduler name (`spring.quartz.scheduler-name`, default `quartzScheduler`) and same
  properties on every node, except thread count and `instanceId` (`AUTO` = unique id).
- Synchronize node clocks to within one second. Never start a non-clustered scheduler on
  tables that other instances use.
- Jobs in progress on a failed node re-run elsewhere only with `requestRecovery()`.
- Beyond about three nodes the cluster-wide lock can reduce throughput.
- `threadCount` limits concurrent jobs per node; too few threads cause misfires.

## 8. Triggers, time zones and misfires

- Quartz cron: seconds, minutes, hours, day-of-month, month, day-of-week, optional year.
  Use `?` in one day field. Spring `@Scheduled` cron has six fields and other weekday numbers.
- Set the zone with `CronScheduleBuilder.inTimeZone(..)`.
- A misfire: a persistent trigger is later than `org.quartz.jobStore.misfireThreshold`
  (default 60000 ms) because the scheduler was down or no thread was free.
- Default `MISFIRE_INSTRUCTION_SMART_POLICY`: cron fires once now; simple depends on the
  repeat count.
- Nightly or batch jobs: `withMisfireHandlingInstructionDoNothing()`. Catch up once:
  `withMisfireHandlingInstructionFireAndProceed()`. `IgnoreMisfires` replays every missed fire.
- Details: [references/triggers-and-misfires.md](references/triggers-and-misfires.md).

## 9. Launch a Spring Batch job from Quartz

- Set `spring.batch.job.enabled=false`, or Boot runs a single `Job` bean on startup.
- Boot 3.5 / Batch 5.2: inject the `JobLauncher` bean and the `Job`. `run` is synchronous
  by default (`SyncTaskExecutor` unless a `@BatchTaskExecutor` bean exists).
- `JobInstance` = Job + identifying `JobParameters`. Re-running a completed instance throws
  `JobInstanceAlreadyCompleteException`. Add one identifying parameter per run:

```java
JobParameters params = new JobParametersBuilder()
        .addLong("scheduledFireTime", context.getScheduledFireTime().getTime())
        .toJobParameters();
jobLauncher.run(settlementJob, params); // wrap checked exceptions in JobExecutionException
```

- Mark the Quartz job `@DisallowConcurrentExecution`. Launching an instance that is still
  running throws `JobExecutionAlreadyRunningException`.
- Batch 6 (Boot 4.x): `JobLauncher` is deprecated for removal; `JobOperator` extends it. Use
  `JobOperator.start(Job, JobParameters)`.

## 10. Testing

- Unit test the service. Unit test the job by calling its setters and `executeInternal`
  with a mocked `JobExecutionContext`. No scheduler, no wall-clock waits.
- In `@SpringBootTest`, set `spring.quartz.auto-startup=false` so triggers do not fire, or
  run a job on demand with `Scheduler.triggerJob(JobKey)`.
- Test JDBC store and cluster settings against PostgreSQL with the official schema.

## 11. Spring Boot 4.x differences

- Module `spring-boot-quartz`; package `org.springframework.boot.autoconfigure.quartz`
  became `org.springframework.boot.quartz.autoconfigure` (`SchedulerFactoryBeanCustomizer`,
  `@QuartzDataSource`, `@QuartzTransactionManager`). Update imports.
- New test starter `spring-boot-starter-quartz-test`.
- New property `spring.quartz.jdbc.continue-on-error` (default `true`).
- Spring Batch 6 launch changes: see section 9.

## Sources

Checked 2026-12-01.
- Boot 3.5.16 Quartz reference: https://docs.spring.io/spring-boot/3.5/reference/io/quartz.html
- Boot 4.2.0 Quartz reference: https://docs.spring.io/spring-boot/reference/io/quartz.html
- Boot properties 3.5.16 / 4.0 / 4.2.0: https://docs.spring.io/spring-boot/3.5/appendix/application-properties/index.html , https://docs.spring.io/spring-boot/4.0/appendix/application-properties/index.html , https://docs.spring.io/spring-boot/appendix/application-properties/index.html
- Boot managed versions (3.5, 4.0, 4.2): https://docs.spring.io/spring-boot/3.5/appendix/dependency-versions/coordinates.html
- Boot 3.5 task scheduling and batch how-to: https://docs.spring.io/spring-boot/3.5/reference/features/task-execution-and-scheduling.html , https://docs.spring.io/spring-boot/3.5/how-to/batch.html
- Boot 3.5 / 4.2 Quartz API: https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/autoconfigure/quartz/SchedulerFactoryBeanCustomizer.html , https://docs.spring.io/spring-boot/api/java/org/springframework/boot/quartz/autoconfigure/SchedulerFactoryBeanCustomizer.html
- Boot 4.0 migration guide: https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-4.0-Migration-Guide
- Boot 3.5.x source (QuartzAutoConfiguration, BatchAutoConfiguration): https://github.com/spring-projects/spring-boot/tree/3.5.x/spring-boot-project/spring-boot-autoconfigure/src/main/java/org/springframework/boot/autoconfigure
- Framework 6.2 javadoc (SchedulerFactoryBean, SchedulerAccessor, QuartzJobBean, SpringBeanJobFactory): https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/scheduling/quartz/package-summary.html
- Framework 6.2 javadoc (AutowireCapableBeanFactory): https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/beans/factory/config/AutowireCapableBeanFactory.html
- Framework 6.2.x source (SchedulerAccessor, SpringBeanJobFactory): https://github.com/spring-projects/spring-framework/tree/6.2.x/spring-context-support/src/main/java/org/springframework/scheduling/quartz
- Framework reference, scheduling: https://docs.spring.io/spring-framework/reference/integration/scheduling.html
- Quartz 2.5.x tutorials: https://www.quartz-scheduler.org/documentation/quartz-2.5.x/tutorials/
- Quartz 2.5.x configuration reference: https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/
- Quartz 2.5.1 API javadoc: https://www.quartz-scheduler.org/api/2.5.x/index.html
- Quartz v2.5.2 schema scripts: https://github.com/quartz-scheduler/quartz/tree/v2.5.2/quartz/src/main/resources/org/quartz/impl/jdbcjobstore
- Batch 5.2 reference and DefaultBatchConfiguration javadoc: https://docs.spring.io/spring-batch/reference/5.2/domain.html , https://docs.spring.io/spring-batch/reference/5.2/job/configuring-launcher.html , https://docs.spring.io/spring-batch/docs/5.2.x/api/org/springframework/batch/core/configuration/support/DefaultBatchConfiguration.html
- Batch 6.0 what's new and JobOperator: https://docs.spring.io/spring-batch/reference/6.0/whatsnew.html , https://docs.spring.io/spring-batch/docs/6.0.x/api/org/springframework/batch/core/launch/JobOperator.html
