# Quartz properties for Spring Boot

Checked 2026-12-01 against the Spring Boot 3.5.16, 4.0 and 4.2.0 application-properties
appendix and the Quartz 2.5.x configuration reference.

## spring.quartz.* (Spring Boot)

| Property | Default | Meaning |
|---|---|---|
| `spring.quartz.auto-startup` | `true` | Start the scheduler automatically after initialization. |
| `spring.quartz.job-store-type` | `memory` | `memory` or `jdbc`. |
| `spring.quartz.scheduler-name` | `quartzScheduler` | Scheduler name (alternative to `org.quartz.scheduler.instanceName`). |
| `spring.quartz.startup-delay` | `0s` | Delay after initialization before the scheduler starts. Useful if no job should run before the whole application has started. Applied in whole seconds. |
| `spring.quartz.wait-for-jobs-to-complete-on-shutdown` | `false` | Wait for running jobs on shutdown. |
| `spring.quartz.overwrite-existing-jobs` | `false` | Configured jobs overwrite job definitions already in the store. |
| `spring.quartz.properties.*` | | Additional raw Quartz properties. |
| `spring.quartz.jdbc.initialize-schema` | `embedded` | `always`, `embedded` or `never`. |
| `spring.quartz.jdbc.schema` | 3.5: `classpath:org/quartz/impl/jdbcjobstore/tables_@@platform@@.sql`; 4.x: no default listed | SQL file used to initialize the schema. |
| `spring.quartz.jdbc.platform` | auto-detected | Value for the `@@platform@@` placeholder. |
| `spring.quartz.jdbc.comment-prefix` | `[#, --]` | Single-line comment prefixes in the scripts. |
| `spring.quartz.jdbc.continue-on-error` | `true` | 4.x only. Continue when a schema script statement fails. |

Notes:
- The standard Quartz scripts drop existing tables first. `initialize-schema=always`
  therefore deletes all triggers on every restart.
- For PostgreSQL, Boot resolves `@@platform@@` to `postgres` (`tables_postgres.sql`).
- Some standard scripts (SQL Server, Azure SQL, Sybase) need editing before use; copy and
  point `spring.quartz.jdbc.schema` at the copy.

## Quartz keys under spring.quartz.properties.*

Prefix every key below with `spring.quartz.properties.`.

### Scheduler

| Key | Default | Notes |
|---|---|---|
| `org.quartz.scheduler.instanceName` | | Must be the same on every node of one logical clustered scheduler. Boot sets the name through `spring.quartz.scheduler-name`. |
| `org.quartz.scheduler.instanceId` | | Unique per node. `AUTO` generates one; `SYS_PROP` reads the `org.quartz.scheduler.instanceId` system property. |
| `org.quartz.scheduler.instanceIdGenerator.class` | `org.quartz.simpl.SimpleInstanceIdGenerator` | Used only with `AUTO`. Host name plus timestamp. `HostnameInstanceIdGenerator` uses the host name only. |
| `org.quartz.scheduler.batchTriggerAcquisitionMaxCount` | `1` | Triggers acquired at once. If > 1 with a JDBC store, set `org.quartz.jobStore.acquireTriggersWithinLock=true`. |
| `org.quartz.scheduler.batchTriggerAcquisitionFireAheadTimeWindow` | `0` | ms a trigger may be acquired and fired early. |

### Thread pool

| Key | Default | Notes |
|---|---|---|
| `org.quartz.threadPool.class` | | `org.quartz.simpl.SimpleThreadPool` ships with Quartz (fixed size). |
| `org.quartz.threadPool.threadCount` | | Concurrent job executions. 1-100 is practical. |
| `org.quartz.threadPool.threadPriority` | `5` | 1-10. |
| `org.quartz.threadPool.threadNamePrefix` | `[Scheduler Name]_Worker` | SimpleThreadPool only. |
| `org.quartz.threadPool.makeThreadsDaemons` | `false` | SimpleThreadPool only. |

Spring Boot does not connect an application `Executor` bean to Quartz. Use these keys, or
call `SchedulerFactoryBean.setTaskExecutor(..)` from a `SchedulerFactoryBeanCustomizer`.

### JDBC job store

With `spring.quartz.job-store-type=jdbc`, Boot gives the `DataSource` to
`SchedulerFactoryBean`, which uses Spring's `LocalDataSourceJobStore`. Do not set
`org.quartz.jobStore.class` or `org.quartz.jobStore.dataSource`.

| Key | Default | Notes |
|---|---|---|
| `org.quartz.jobStore.driverDelegateClass` | | SQL dialect. PostgreSQL: `org.quartz.impl.jdbcjobstore.PostgreSQLDelegate`. Generic: `org.quartz.impl.jdbcjobstore.StdJDBCDelegate`. |
| `org.quartz.jobStore.tablePrefix` | `QRTZ_` | Lets several table sets share one database. |
| `org.quartz.jobStore.useProperties` | `false` | `true`: JobDataMap values must be strings; avoids serialized BLOBs. |
| `org.quartz.jobStore.misfireThreshold` | `60000` | ms a trigger may be late before it counts as misfired. |
| `org.quartz.jobStore.isClustered` | `false` | Must be `true` when several instances share the tables. |
| `org.quartz.jobStore.clusterCheckinInterval` | `15000` | ms between node check-ins. Affects failure detection speed. |
| `org.quartz.jobStore.maxMisfiresToHandleAtATime` | `20` | Misfired triggers handled per pass. |
| `org.quartz.jobStore.acquireTriggersWithinLock` | `false` | See `batchTriggerAcquisitionMaxCount`. |
| `org.quartz.jobStore.txIsolationLevelSerializable` | `false` | Serializable isolation on job store connections. |

### Example (PostgreSQL, clustered)

```yaml
spring:
  quartz:
    job-store-type: jdbc
    jdbc:
      initialize-schema: never
    overwrite-existing-jobs: true
    wait-for-jobs-to-complete-on-shutdown: true
    properties:
      org.quartz.scheduler.instanceId: AUTO
      org.quartz.jobStore.driverDelegateClass: org.quartz.impl.jdbcjobstore.PostgreSQLDelegate
      org.quartz.jobStore.isClustered: true
      org.quartz.jobStore.clusterCheckinInterval: 15000
      org.quartz.jobStore.misfireThreshold: 60000
      org.quartz.threadPool.threadCount: 10
```

`overwrite-existing-jobs` and `wait-for-jobs-to-complete-on-shutdown` are choices, not
defaults. Decide them per service.

## Sources

- https://docs.spring.io/spring-boot/3.5/appendix/application-properties/index.html (3.5.16)
- https://docs.spring.io/spring-boot/4.0/appendix/application-properties/index.html (4.0)
- https://docs.spring.io/spring-boot/appendix/application-properties/index.html (4.2.0)
- https://docs.spring.io/spring-boot/3.5/reference/io/quartz.html (3.5.16)
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/ConfigMain.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/ConfigThreadPool.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/ConfigJobStoreTX.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/ConfigJDBCJobStoreClustering.html
- https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/scheduling/quartz/SchedulerFactoryBean.html
- https://github.com/spring-projects/spring-boot/blob/3.5.x/spring-boot-project/spring-boot-autoconfigure/src/main/java/org/springframework/boot/autoconfigure/quartz/QuartzDataSourceScriptDatabaseInitializer.java (platform mapping)
