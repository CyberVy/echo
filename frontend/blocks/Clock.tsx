"use client"

import { useSyncExternalStore } from "react"
import { get_time } from "@core/time"
import { join_classes } from "@/components/utils"

export type ClockProps = {
    className?: string
}

const second_subscribers = new Set<() => void>()
let second_timer: ReturnType<typeof setInterval> | null = null
let current_timestamp = Date.now()

function subscribe_second(callback: () => void) {
    second_subscribers.add(callback)
    if (!second_timer) {
        current_timestamp = Date.now()
        second_timer = setInterval(() => {
            current_timestamp = Date.now()
            for (const sub of second_subscribers) {
                sub()
            }
        }, 1000)
    }
    return () => {
        second_subscribers.delete(callback)
        if (second_subscribers.size === 0 && second_timer) {
            clearInterval(second_timer)
            second_timer = null
        }
    }
}

function get_second_snapshot() {
    return current_timestamp
}

function Clock({ className }: ClockProps) {
    const timestamp = useSyncExternalStore(subscribe_second, get_second_snapshot, get_second_snapshot)
    const clock = get_time(timestamp)

    return (
        <time
            aria-label="Current time"
            className={join_classes(
                "inline-flex items-baseline font-light tracking-tight tabular-nums leading-none text-ui-label-strong text-2xl",
                className
            )}
        >
            <span>{clock.hour}</span>
            <span className="mx-px text-ui-label-tertiary">:</span>
            <span>{clock.minute}</span>
            <span className="mx-px text-ui-label-tertiary">:</span>
            <span className="text-ui-label-secondary">{clock.second}</span>
        </time>
    )
}

export { Clock }
