"use client"

import { useCallback, type ComponentPropsWithoutRef } from "react"
import { join_classes } from "@/components/utils"

const VIEW_SIZE = 192
const NODE_RADIUS = 13
const RING_RADIUS = 12.1
const RING_STROKE_WIDTH = 1.8
const NODE_BOX_SIZE = 28
const TRACK_HEIGHT = 1.4
const TRACK_BOX_HEIGHT = TRACK_HEIGHT + 2
const ACTIVE_LINK_HEIGHT = 5
const ACTIVE_LINK_BOX_HEIGHT = ACTIVE_LINK_HEIGHT + 2

type NodeSpec = {
    id: string
    cx: number
    cy: number
    ring_delay: string
    core_delay: string
}

type LinkSpec = {
    id: string
    from: NodeSpec
    to: NodeSpec
    track_delay: string
    active_delay: string
}

const TOP_NODE: NodeSpec = { id: "top", cx: 96, cy: 54, ring_delay: "0.05s", core_delay: "0.76s" }
const LEFT_NODE: NodeSpec = { id: "left", cx: 47.5, cy: 134, ring_delay: "0.13s", core_delay: "0.83s" }
const RIGHT_NODE: NodeSpec = { id: "right", cx: 144.5, cy: 134, ring_delay: "0.21s", core_delay: "0.9s" }

const NODES: readonly NodeSpec[] = [TOP_NODE, LEFT_NODE, RIGHT_NODE]

const LINKS: readonly LinkSpec[] = [
    { id: "left", from: TOP_NODE, to: LEFT_NODE, track_delay: "0.12s", active_delay: "0.28s" },
    { id: "right", from: TOP_NODE, to: RIGHT_NODE, track_delay: "0.18s", active_delay: "0.36s" },
    { id: "bottom", from: LEFT_NODE, to: RIGHT_NODE, track_delay: "0.24s", active_delay: "0.46s" }
]

function to_percent(value: number): string {
    return `${(value / VIEW_SIZE) * 100}%`
}

function get_link_geometry(from: NodeSpec, to: NodeSpec) {
    const dx = to.cx - from.cx
    const dy = to.cy - from.cy
    const center_distance = Math.hypot(dx, dy)
    const length = center_distance - RING_RADIUS * 2
    const angle_deg = (Math.atan2(dy, dx) * 180) / Math.PI
    const start_x = from.cx + (dx / center_distance) * RING_RADIUS
    const start_y = from.cy + (dy / center_distance) * RING_RADIUS
    return { start_x, start_y, length, angle_deg }
}

type LaunchLogoProps = ComponentPropsWithoutRef<"div"> & {
    size?: number
}

function LaunchLogo({ size = 192, className, style, ...props }: LaunchLogoProps) {
    return (
        <div
            role="img"
            aria-label="Netchecker"
            className={join_classes("nc-launch-logo relative", className)}
            style={{ width: size, height: size, ...style }}
            {...props}
        >
            <style>{`
                .nc-gpu-layer {
                    will-change: transform, opacity;
                }

                .nc-node-ring-layer {
                    transform-origin: center;
                    transform: scale(0.55);
                    opacity: 0;
                    animation: nc_ring_bloom 0.52s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }

                .nc-link-track-layer {
                    transform-origin: 0% 50%;
                    transform: scaleX(0);
                    opacity: 0;
                    animation: nc_link_extend 0.52s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }

                .nc-link-active-layer {
                    transform-origin: 0% 50%;
                    transform: scaleX(0);
                    opacity: 0;
                    animation: nc_link_extend 0.66s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }

                .nc-node-core-layer {
                    transform-origin: center;
                    transform: scale(0.35);
                    opacity: 0;
                    animation: nc_core_bloom 0.52s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }

                @keyframes nc_ring_bloom {
                    0% {
                        transform: scale(0.55);
                        opacity: 0;
                    }
                    100% {
                        transform: scale(1);
                        opacity: 1;
                    }
                }

                @keyframes nc_link_extend {
                    0% {
                        transform: scaleX(0);
                        opacity: 0;
                    }
                    15% {
                        opacity: 1;
                    }
                    100% {
                        transform: scaleX(1);
                        opacity: 1;
                    }
                }

                @keyframes nc_core_bloom {
                    0% {
                        transform: scale(0.35);
                        opacity: 0;
                    }
                    100% {
                        transform: scale(1);
                        opacity: 1;
                    }
                }
            `}</style>

            {/* Connecting Network Links (Each Edge Promoted as an Independent GPU Layer) */}
            {LINKS.map((link) => {
                const { start_x, start_y, length, angle_deg } = get_link_geometry(link.from, link.to)
                return (
                    <div key={link.id} className="pointer-events-none absolute inset-0">
                        {/* Blueprint Guide Track */}
                        <div
                            className="absolute"
                            style={{
                                left: to_percent(start_x),
                                top: to_percent(start_y - TRACK_BOX_HEIGHT / 2),
                                width: to_percent(length),
                                height: to_percent(TRACK_BOX_HEIGHT),
                                transformOrigin: "0% 50%",
                                transform: `rotate(${angle_deg}deg)`
                            }}
                        >
                            <svg
                                viewBox={`0 0 100 ${TRACK_BOX_HEIGHT}`}
                                preserveAspectRatio="none"
                                className="nc-gpu-layer nc-link-track-layer block h-full w-full"
                                style={{ animationDelay: link.track_delay }}
                            >
                                <rect
                                    x="0"
                                    y="1"
                                    width="100"
                                    height={TRACK_HEIGHT}
                                    fill="currentColor"
                                    fillOpacity="0.22"
                                />
                            </svg>
                        </div>

                        {/* Active Bold Network Edge */}
                        <div
                            className="absolute"
                            style={{
                                left: to_percent(start_x),
                                top: to_percent(start_y - ACTIVE_LINK_BOX_HEIGHT / 2),
                                width: to_percent(length),
                                height: to_percent(ACTIVE_LINK_BOX_HEIGHT),
                                transformOrigin: "0% 50%",
                                transform: `rotate(${angle_deg}deg)`
                            }}
                        >
                            <svg
                                viewBox={`0 0 100 ${ACTIVE_LINK_BOX_HEIGHT}`}
                                preserveAspectRatio="none"
                                className="nc-gpu-layer nc-link-active-layer block h-full w-full"
                                style={{ animationDelay: link.active_delay }}
                            >
                                <rect x="0" y="1" width="100" height={ACTIVE_LINK_HEIGHT} fill="currentColor" />
                            </svg>
                        </div>
                    </div>
                )
            })}

            {/* Node Outline Rings (Independent GPU Layers) */}
            {NODES.map((node) => (
                <svg
                    key={`ring-${node.id}`}
                    viewBox={`-${NODE_BOX_SIZE / 2} -${NODE_BOX_SIZE / 2} ${NODE_BOX_SIZE} ${NODE_BOX_SIZE}`}
                    className="nc-gpu-layer nc-node-ring-layer pointer-events-none absolute block"
                    style={{
                        left: to_percent(node.cx - NODE_BOX_SIZE / 2),
                        top: to_percent(node.cy - NODE_BOX_SIZE / 2),
                        width: to_percent(NODE_BOX_SIZE),
                        height: to_percent(NODE_BOX_SIZE),
                        animationDelay: node.ring_delay
                    }}
                >
                    <circle
                        cx="0"
                        cy="0"
                        r={RING_RADIUS}
                        stroke="currentColor"
                        strokeWidth={RING_STROKE_WIDTH}
                        fill="currentColor"
                        fillOpacity="0.08"
                    />
                </svg>
            ))}

            {/* Solid Node Cores (Independent GPU Layers) */}
            {NODES.map((node) => (
                <svg
                    key={`core-${node.id}`}
                    viewBox={`-${NODE_BOX_SIZE / 2} -${NODE_BOX_SIZE / 2} ${NODE_BOX_SIZE} ${NODE_BOX_SIZE}`}
                    className="nc-gpu-layer nc-node-core-layer pointer-events-none absolute block"
                    style={{
                        left: to_percent(node.cx - NODE_BOX_SIZE / 2),
                        top: to_percent(node.cy - NODE_BOX_SIZE / 2),
                        width: to_percent(NODE_BOX_SIZE),
                        height: to_percent(NODE_BOX_SIZE),
                        animationDelay: node.core_delay
                    }}
                >
                    <circle cx="0" cy="0" r={NODE_RADIUS} fill="currentColor" />
                </svg>
            ))}
        </div>
    )
}

export type LaunchAnimationProps = {
    className?: string
    on_finish?: () => void
}

function LaunchAnimation({ className, on_finish }: LaunchAnimationProps) {
    const attach_launch_timer = useCallback(
        (node: HTMLDivElement | null) => {
            if (!node) return
            const finish_timer = setTimeout(() => {
                on_finish?.()
            }, 1500)

            return () => {
                clearTimeout(finish_timer)
            }
        },
        [on_finish]
    )

    return (
        <div
            ref={attach_launch_timer}
            className={join_classes(
                "fixed inset-0 z-50 flex items-center justify-center bg-white dark:bg-black text-black dark:text-white overflow-hidden transition-opacity duration-300 ease-out cursor-default",
                className
            )}
        >
            <LaunchLogo size={160} className="shrink-0 text-black dark:text-white" />
        </div>
    )
}

export { LaunchAnimation }
