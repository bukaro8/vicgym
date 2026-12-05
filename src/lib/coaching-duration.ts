import { completedWorkoutDurationSeconds, type WorkoutDurationInput } from "./workout-duration";
/** Conservative reporting heuristic, not measured active exercise time. Never changes stored timestamps. */
export function coachingWorkoutDuration(input: WorkoutDurationInput) {
    const spanSeconds = completedWorkoutDurationSeconds(input);
    const start = new Date(input.startedAt ?? "").getTime();
    const end = new Date(input.completedAt ?? "").getTime();
    const times = [input.cardioStoppedAt, ...(input.exerciseSessions ?? []).flatMap(e => e.setLogs.map(s => s.completedAt))].filter(Boolean).map(t => new Date(t!).getTime()).filter(t => Number.isFinite(t) && t >= start && t <= end).sort((a, b) => a - b);
    if (spanSeconds === null || !times.length)
        return { spanSeconds, reliableSeconds: null, reason: "No usable completed activity timestamps" };
    if (spanSeconds > 21600 || times.some((t, i) => t - (i ? times[i - 1] : start) > 3600000))
        return { spanSeconds, reliableSeconds: null, reason: "Long session or logging gap; actual training duration is uncertain" };
    return { spanSeconds, reliableSeconds: spanSeconds, reason: null };
}
export function restTimerTarget(rest: {
    configuredSeconds?: number;
    adjustments?: unknown;
}) {
    const adjustments = Array.isArray(rest.adjustments) ? rest.adjustments : [];
    const adjustmentSeconds = adjustments.reduce((n, a) => n + (a && typeof a === "object" && typeof a.seconds === "number" && Number.isFinite(a.seconds) ? a.seconds : 0), 0);
    return { adjustmentSeconds, targetSeconds: typeof rest.configuredSeconds === "number" && Number.isFinite(rest.configuredSeconds) ? Math.max(0, rest.configuredSeconds + adjustmentSeconds) : null };
}
export const coachingDurationNote="Logged session spans include rest and cardio. Sessions with missing timestamps, a span over 6h or an activity gap over 1h are excluded; active exercise time is not inferred.";
export function summariseCoachingDurations(sessions:WorkoutDurationInput[]){
 let reliableSeconds=0,excludedDurationSessions=0;
 for(const session of sessions){const result=coachingWorkoutDuration(session);if(result.reliableSeconds===null)excludedDurationSessions++;else reliableSeconds+=result.reliableSeconds;}
 return {reliableSeconds,minutes:Math.round(reliableSeconds/60),excludedDurationSessions};
}
export function coachingDurationLabel(input:WorkoutDurationInput){const duration=coachingWorkoutDuration(input);return duration.reliableSeconds===null?"Duration unavailable (unreliable timestamps)":`${Math.round(duration.reliableSeconds/60)} min logged session span`;}
