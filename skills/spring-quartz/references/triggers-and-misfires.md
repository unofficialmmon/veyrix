# Quartz triggers and misfires

Checked 2026-12-01 against the Quartz 2.5.x tutorials (lessons 4, 5, 6) and the Quartz
2.5.1 API javadoc (`Trigger`, `SimpleTrigger`, `CronTrigger`, `SimpleTriggerImpl`,
`CronTriggerImpl`, `CronScheduleBuilder`, `SimpleScheduleBuilder`, `CronExpression`).

## Cron expressions (Quartz format)

Fields, separated by white space: seconds, minutes, hours, day-of-month, month,
day-of-week, year (optional).

- Example: `0 0 12 ? * WED` = every Wednesday at 12:00:00.
- `?` = no specific value; allowed only in day-of-month and day-of-week.
- `L` = last (day-of-month, day-of-week). `#` = nth weekday, e.g. `6#3` = third Friday.
- Use names for months (`JAN-DEC`) and weekdays (`SUN-SAT`). Quartz weekday numbers start
  at 1 = Sunday, unlike Spring `@Scheduled` cron.
- `0/15` in minutes = every 15 minutes from minute 0. `/35` is not "every 35 minutes";
  it means minutes 0 and 35.
- `cronSchedule(String)` throws a runtime exception for an invalid expression.
  `cronScheduleNonvalidatedExpression(String)` throws `ParseException` instead.

## Time zones

- `CronScheduleBuilder.inTimeZone(TimeZone)` sets the zone in which the expression is
  resolved. Set it explicitly instead of relying on the JVM default.

## When a misfire happens

- A persistent trigger misses its fire time because the scheduler was shut down or no
  worker thread was free.
- The trigger counts as misfired only when it is later than
  `org.quartz.jobStore.misfireThreshold` (default 60000 ms).
- At startup the scheduler finds misfired persistent triggers and applies each trigger's
  misfire instruction.

## Instructions common to all triggers

| Constant | Behavior |
|---|---|
| `Trigger.MISFIRE_INSTRUCTION_SMART_POLICY` | Default. Trigger type decides (see below). |
| `Trigger.MISFIRE_INSTRUCTION_IGNORE_MISFIRE_POLICY` | No misfire evaluation. Fires as soon as possible and updates as if it fired on time. Missed fires are replayed rapidly (a 15 s trigger that misfired for 5 min fires 20 times). |

## CronTrigger

| Constant | Builder method | Behavior |
|---|---|---|
| `MISFIRE_INSTRUCTION_FIRE_ONCE_NOW` | `withMisfireHandlingInstructionFireAndProceed()` | Fire once now, then continue the schedule. |
| `MISFIRE_INSTRUCTION_DO_NOTHING` | `withMisfireHandlingInstructionDoNothing()` | Do not fire now. Move to the next scheduled time after now (respecting the Calendar). |
| `MISFIRE_INSTRUCTION_IGNORE_MISFIRE_POLICY` | `withMisfireHandlingInstructionIgnoreMisfires()` | See common table. |

Smart policy for `CronTrigger` = `MISFIRE_INSTRUCTION_FIRE_ONCE_NOW`.

Note: the lesson 6 tutorial lists `MISFIRE_INSTRUCTION_FIRE_NOW` for CronTrigger. The API
javadoc constant is `MISFIRE_INSTRUCTION_FIRE_ONCE_NOW`. Use the javadoc name.

## SimpleTrigger

| Constant | Builder method | Behavior |
|---|---|---|
| `MISFIRE_INSTRUCTION_FIRE_NOW` | `withMisfireHandlingInstructionFireNow()` | Fire now. For one-shot triggers. With repeat count > 0 it acts as `RESCHEDULE_NOW_WITH_REMAINING_REPEAT_COUNT`. |
| `MISFIRE_INSTRUCTION_RESCHEDULE_NOW_WITH_EXISTING_REPEAT_COUNT` | `withMisfireHandlingInstructionNowWithExistingCount()` | Reschedule to now, repeat count unchanged. Obeys end time. Forgets original start time and repeat count. |
| `MISFIRE_INSTRUCTION_RESCHEDULE_NOW_WITH_REMAINING_REPEAT_COUNT` | `withMisfireHandlingInstructionNowWithRemainingCount()` | Reschedule to now, repeat count = what it would be without misses. Obeys end time. Can complete right after firing. |
| `MISFIRE_INSTRUCTION_RESCHEDULE_NEXT_WITH_REMAINING_COUNT` | `withMisfireHandlingInstructionNextWithRemainingCount()` | Wait for next scheduled time, repeat count = what it would be without misses. Can go straight to COMPLETE. |
| `MISFIRE_INSTRUCTION_RESCHEDULE_NEXT_WITH_EXISTING_COUNT` | `withMisfireHandlingInstructionNextWithExistingCount()` | Wait for next scheduled time, repeat count unchanged. Can go to COMPLETE if end time arrived. |

Smart policy for `SimpleTrigger`:
- repeat count 0 -> `FIRE_NOW`
- repeat count `REPEAT_INDEFINITELY` -> `RESCHEDULE_NEXT_WITH_REMAINING_COUNT`
  (with a non-null end time, the trigger may never fire again if the end time passed
  during the misfire)
- repeat count > 0 -> `RESCHEDULE_NOW_WITH_EXISTING_REPEAT_COUNT`

## Choosing an instruction

- Nightly or batch jobs that must not run at an unexpected hour: `DoNothing`.
- Jobs that must run at least once after downtime: `FireAndProceed` (cron) or
  `FireNow` (one-shot simple trigger).
- Avoid `IgnoreMisfires` unless replaying every missed fire is intended.
- Pair the instruction with an adequate `org.quartz.threadPool.threadCount`; thread
  starvation also causes misfires.

## Calendars

- A Quartz `org.quartz.Calendar` excludes time ranges from a trigger's schedule (for
  example holidays). Implementations are in `org.quartz.impl.calendar`.
- In Spring Boot, declare the Calendar as a bean; it is registered under its bean name.
  Reference it with `TriggerBuilder.modifiedByCalendar("<beanName>")`.

## Sources

- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/tutorials/tutorial-lesson-04.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/tutorials/tutorial-lesson-05.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/tutorials/tutorial-lesson-06.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/Trigger.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/CronTrigger.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/SimpleTrigger.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/impl/triggers/CronTriggerImpl.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/impl/triggers/SimpleTriggerImpl.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/CronScheduleBuilder.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/SimpleScheduleBuilder.html
- https://www.quartz-scheduler.org/api/2.5.x/org/quartz/CronExpression.html
- https://www.quartz-scheduler.org/documentation/quartz-2.5.x/configuration/ConfigJobStoreTX.html (misfireThreshold)
- https://docs.spring.io/spring-boot/3.5/reference/io/quartz.html (Calendar beans)
