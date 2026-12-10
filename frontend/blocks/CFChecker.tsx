"use client"

import { useCallback, useRef, useState } from "react"
import { Check, ChevronRight, Copy } from "lucide-react"
import { get_airport_by_iata } from "@core/airports"
import { AnimatedGlowText, Text, view_switcher_controller } from "@/components"
import { useController } from "@/components/hooks"
import { join_classes } from "@/components/utils"
import { MONITORED_NODES, network_controller } from "@/core/controllers/network"
import { Clock } from "./Clock"

type IpField = "ipv4" | "ipv6"

export type CFCheckerProps = {
    className?: string
    hidden?: boolean
}

function get_latency_tone_class(latency: number | undefined): string {
    if (latency === undefined) return "text-ui-label-tertiary"
    if (latency <= 200) return "text-green-500 dark:text-green-300"
    if (latency <= 300) return "text-yellow-500 dark:text-yellow-300"
    return "text-red-500 dark:text-red-300"
}

function CFChecker({ className, hidden }: CFCheckerProps) {
    const network_state = useController(network_controller, { events: "change" })
    const [copied_field, set_copied_field] = useState<IpField | null>(null)
    const copy_timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null)

    const attach_container = useCallback((node: HTMLDivElement | null) => {
        if (!node) return
        const release_network = network_controller.acquire()
        return () => {
            release_network()
            if (copy_timer_ref.current !== null) {
                clearTimeout(copy_timer_ref.current)
                copy_timer_ref.current = null
            }
        }
    }, [])

    const handle_copy_ip = useCallback((field: IpField, value: string) => {
        if (!value || typeof navigator === "undefined" || !navigator.clipboard) return
        navigator.clipboard.writeText(value).catch(() => {})
        set_copied_field(field)
        if (copy_timer_ref.current !== null) {
            clearTimeout(copy_timer_ref.current)
        }
        copy_timer_ref.current = setTimeout(() => {
            copy_timer_ref.current = null
            set_copied_field(null)
        }, 1500)
    }, [])

    const handle_select_node = useCallback((address: string) => {
        network_controller.focus_node(address)
        view_switcher_controller.switch_view("map", "network_checker_view_switcher")
    }, [])

    const online_latencies: number[] = []
    for (const node of MONITORED_NODES) {
        const latency = network_state.records[node.address]?.latency
        if (latency !== undefined) {
            online_latencies.push(latency)
        }
    }
    const min_latency = online_latencies.length > 0 ? Math.min(...online_latencies) : null

    return (
        <div
            ref={attach_container}
            className={join_classes("mx-auto w-full max-w-2xl px-5 pb-32 pt-3 sm:pt-6", className)}
            hidden={hidden}
        >
            <header className="mb-5 flex items-baseline justify-between gap-4">
                <h1 className="text-[34px] font-bold leading-none tracking-tight text-ui-label-strong">Status</h1>
                <Clock className="text-[24px] sm:text-[28px]" />
            </header>

            <section
                aria-label="IP addresses"
                className="mb-7 overflow-hidden rounded-2xl border border-ui-separator bg-ui-fill-faint divide-y divide-ui-separator"
            >
                {(
                    [
                        { field: "ipv4", label: "IPv4", value: network_state.ipv4 },
                        { field: "ipv6", label: "IPv6", value: network_state.ipv6 }
                    ] as const
                ).map(({ field, label, value }) => {
                    const is_copied = copied_field === field
                    return (
                        <button
                            key={field}
                            type="button"
                            disabled={!value}
                            onClick={() => handle_copy_ip(field, value)}
                            className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-ui-fill-subtle enabled:active:bg-ui-fill-active"
                        >
                            <Text as="span" variant="caption" weight="medium" tone="secondary" className="shrink-0">
                                {label}
                            </Text>
                            <span className="flex min-w-0 items-center gap-2">
                                <Text as="span" variant="callout" mono truncate className="text-right">
                                    {value || <AnimatedGlowText text="Pending" />}
                                </Text>
                                {value &&
                                    (is_copied ? (
                                        <Check className="size-3.5 shrink-0 text-ui-label" aria-hidden="true" />
                                    ) : (
                                        <Copy className="size-3.5 shrink-0 text-ui-label-tertiary" aria-hidden="true" />
                                    ))}
                            </span>
                        </button>
                    )
                })}
            </section>

            <section aria-label="Network nodes">
                <div className="mb-2 flex items-baseline justify-between px-0.5">
                    <Text as="h2" variant="overline" tone="secondary" className="tracking-widest">
                        Nodes
                    </Text>
                    <Text as="div" variant="caption" tone="secondary" mono>
                        {online_latencies.length}/{MONITORED_NODES.length}
                        {min_latency !== null ? ` · ${min_latency} ms` : ""}
                    </Text>
                </div>

                <div className="divide-y divide-ui-separator border-y border-ui-separator">
                    {MONITORED_NODES.map((node) => {
                        const response = network_state.records[node.address]
                        const dns_record = network_state.dns_records[node.address]
                        const resolved_ips = dns_record ? [...dns_record.ipv4, ...dns_record.ipv6] : []
                        const latency = response?.latency
                        const airport = response?.colo ? get_airport_by_iata(response.colo) : null
                        const status_tone_class = get_latency_tone_class(latency)
                        const primary_title = airport?.city ?? response?.colo ?? null

                        return (
                            <button
                                key={node.address}
                                type="button"
                                onClick={() => handle_select_node(node.address)}
                                className="group flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-ui-fill-faint active:bg-ui-fill-subtle"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 text-xs leading-tight text-ui-label-secondary">
                                        <span
                                            aria-hidden="true"
                                            className={join_classes(
                                                "size-1.5 shrink-0 rounded-full bg-current",
                                                status_tone_class
                                            )}
                                        />
                                        <span className="truncate">{node.host}</span>
                                    </div>
                                    <div
                                        className={join_classes(
                                            "mt-0.5 truncate text-[22px] font-normal leading-tight tracking-tight sm:text-[24px]",
                                            primary_title ? "text-ui-label-strong" : "text-ui-label-tertiary"
                                        )}
                                    >
                                        {primary_title ?? <AnimatedGlowText text="Connecting" />}
                                    </div>
                                    <div className="mt-1 flex items-center gap-1.5 text-[11px] leading-tight font-mono tabular-nums text-ui-label-tertiary">
                                        {response?.colo && (
                                            <>
                                                <span className="shrink-0 text-ui-label-secondary">
                                                    {response.colo}
                                                </span>
                                                <span aria-hidden="true">·</span>
                                            </>
                                        )}
                                        <span className="truncate">{resolved_ips[0] ?? "--"}</span>
                                        {resolved_ips.length > 1 && (
                                            <span className="shrink-0 rounded bg-ui-fill-subtle px-1 py-px text-[10px] text-ui-label-secondary">
                                                +{resolved_ips.length - 1}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                    {latency !== undefined ? (
                                        <div className="flex items-baseline gap-1">
                                            <span className="text-[36px] font-light leading-none tracking-tight tabular-nums text-ui-label-strong sm:text-[42px]">
                                                {latency}
                                            </span>
                                            <span className="text-xs font-normal text-ui-label-secondary">ms</span>
                                        </div>
                                    ) : (
                                        <span className="text-[32px] font-light leading-none tracking-tight tabular-nums text-ui-label-tertiary sm:text-[36px]">
                                            --
                                        </span>
                                    )}
                                    <ChevronRight
                                        aria-hidden="true"
                                        className="size-4 text-ui-label-tertiary transition-transform duration-150 group-hover:translate-x-0.5"
                                    />
                                </div>
                            </button>
                        )
                    })}
                </div>
            </section>
        </div>
    )
}

export { CFChecker }
