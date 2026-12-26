"use client"

import { useCallback, useRef, useState } from "react"
import {
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    Compass,
    Copy,
    Maximize2,
    Navigation,
    X
} from "lucide-react"
import * as maplibregl from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import maplibre_worker_url from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import { get_airport_by_iata } from "@core/airports"
import { Button, List, Text, button_effects } from "@/components"
import { useController } from "@/components/hooks"
import { join_classes } from "@/components/utils"
import { MONITORED_NODES, network_controller } from "@/core/controllers/network"
import { get_coords } from "@/core/location"
import "./Map.css"

maplibregl.setWorkerUrl(maplibre_worker_url)

type MapFeature = {
    type: "Feature"
    geometry: { type: "Point"; coordinates: [number, number] }
    properties: {
        address: string
        label: string
        is_current_location: boolean
        is_selected: boolean
    }
}

export type MapScreenProps = {
    className?: string
}

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty"
const INITIAL_CENTER: [number, number] = [120, 30]
const INITIAL_ZOOM = 4
const SOURCE_ID = "network-locations"
const LAYER_HALO_ID = "network-location-halo"
const LAYER_CIRCLES_ID = "network-location-circles"
const LAYER_LABELS_ID = "network-location-labels"
const CAMERA_PADDING = { top: 76, right: 64, bottom: 250, left: 20 }
const OVERLAP_OFFSET_DEG = 0.012
const MAP_CONTROL_BUTTON_CLASS =
    "size-11 rounded-2xl border border-ui-border bg-ui-surface-elevated text-ui-label shadow-ui-elevated backdrop-blur-md hover:bg-ui-fill-subtle active:bg-ui-fill-active"

function get_latency_tone_class(latency: number | undefined): string {
    if (latency === undefined) return "text-ui-label-tertiary"
    if (latency <= 200) return "text-ui-success"
    if (latency <= 300) return "text-ui-warning"
    return "text-ui-destructive"
}

function build_map_features(current_location: [number, number] | null): MapFeature[] {
    const { records, selected_address } = network_controller.state
    const coord_buckets = new globalThis.Map<string, string[]>()

    for (const node of MONITORED_NODES) {
        const response = records[node.address]
        if (response?.latitude == null || response.longitude == null) continue
        const bucket_key = `${response.latitude.toFixed(4)},${response.longitude.toFixed(4)}`
        const list = coord_buckets.get(bucket_key)
        if (list) {
            list.push(node.address)
        } else {
            coord_buckets.set(bucket_key, [node.address])
        }
    }

    const features: MapFeature[] = []

    if (current_location) {
        features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: current_location },
            properties: {
                address: "",
                label: "My Location",
                is_current_location: true,
                is_selected: false
            }
        })
    }

    let selected_feature: MapFeature | null = null

    for (const node of MONITORED_NODES) {
        const response = records[node.address]
        if (response?.latitude == null || response.longitude == null) continue

        const bucket_key = `${response.latitude.toFixed(4)},${response.longitude.toFixed(4)}`
        const siblings = coord_buckets.get(bucket_key) ?? [node.address]
        const sibling_index = siblings.indexOf(node.address)
        let lng = response.longitude
        let lat = response.latitude

        if (siblings.length > 1 && sibling_index >= 0) {
            const angle = (2 * Math.PI * sibling_index) / siblings.length
            lng += Math.cos(angle) * OVERLAP_OFFSET_DEG
            lat += Math.sin(angle) * OVERLAP_OFFSET_DEG
        }

        const is_selected = selected_address === node.address
        const label = response.colo || node.host

        const feature: MapFeature = {
            type: "Feature",
            geometry: { type: "Point", coordinates: [lng, lat] },
            properties: {
                address: node.address,
                label,
                is_current_location: false,
                is_selected
            }
        }

        if (is_selected) {
            selected_feature = feature
        } else {
            features.push(feature)
        }
    }

    if (selected_feature) {
        features.push(selected_feature)
    }

    return features
}

function MapScreen({ className }: MapScreenProps) {
    const network_state = useController(network_controller, { events: "change" })
    const [is_drawer_expanded, set_is_drawer_expanded] = useState(false)
    const [is_rotated, set_is_rotated] = useState(false)
    const [is_locating, set_is_locating] = useState(false)
    const [copied_value, set_copied_value] = useState<string | null>(null)

    const map_container_ref = useRef<HTMLDivElement | null>(null)
    const map_instance_ref = useRef<maplibregl.Map | null>(null)
    const current_location_ref = useRef<[number, number] | null>(null)
    const handled_focus_seq_ref = useRef<number>(0)
    const has_initial_fit_ref = useRef(false)
    const compass_icon_ref = useRef<SVGSVGElement | null>(null)
    const is_rotated_ref = useRef(false)
    const copy_timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null)

    const sync_markers = useCallback((map: maplibregl.Map) => {
        const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined
        if (!source) return
        source.setData({
            type: "FeatureCollection",
            features: build_map_features(current_location_ref.current)
        })
    }, [])

    const fit_all_nodes = useCallback((map: maplibregl.Map, duration: number): boolean => {
        const coords: [number, number][] = []
        for (const node of MONITORED_NODES) {
            const response = network_controller.state.records[node.address]
            if (response?.latitude != null && response.longitude != null) {
                coords.push([response.longitude, response.latitude])
            }
        }
        if (current_location_ref.current) {
            coords.push(current_location_ref.current)
        }

        if (coords.length === 0) return false

        if (coords.length === 1) {
            map.flyTo({
                center: coords[0],
                zoom: 8,
                padding: CAMERA_PADDING,
                duration,
                essential: true
            })
            return true
        }

        const bounds = new maplibregl.LngLatBounds(coords[0], coords[0])
        for (const coord of coords) {
            bounds.extend(coord)
        }
        map.fitBounds(bounds, {
            padding: CAMERA_PADDING,
            maxZoom: 10,
            duration
        })
        return true
    }, [])

    const try_fulfill_focus = useCallback((map: maplibregl.Map) => {
        const container = map_container_ref.current
        if (!container || container.clientWidth === 0 || container.clientHeight === 0) return

        const { focus_request, records } = network_controller.state
        if (!focus_request || focus_request.seq <= handled_focus_seq_ref.current) return

        const response = records[focus_request.address]
        if (response?.latitude == null || response.longitude == null) return

        handled_focus_seq_ref.current = focus_request.seq
        has_initial_fit_ref.current = true
        set_is_drawer_expanded(false)
        map.flyTo({
            center: [response.longitude, response.latitude],
            zoom: Math.max(map.getZoom(), 7),
            padding: CAMERA_PADDING,
            duration: 750,
            essential: true
        })
    }, [])

    const try_initial_fit = useCallback(
        (map: maplibregl.Map, duration: number) => {
            if (has_initial_fit_ref.current) return
            const container = map_container_ref.current
            if (!container || container.clientWidth === 0 || container.clientHeight === 0) return
            if (network_controller.state.selected_address !== null) return

            if (fit_all_nodes(map, duration)) {
                has_initial_fit_ref.current = true
            }
        },
        [fit_all_nodes]
    )

    const handle_copy_value = useCallback((value: string) => {
        if (!value || typeof navigator === "undefined" || !navigator.clipboard) return
        navigator.clipboard.writeText(value).catch(() => {})
        set_copied_value(value)
        if (copy_timer_ref.current !== null) {
            clearTimeout(copy_timer_ref.current)
        }
        copy_timer_ref.current = setTimeout(() => {
            copy_timer_ref.current = null
            set_copied_value(null)
        }, 1500)
    }, [])

    const attach_map = useCallback(
        (node: HTMLDivElement | null) => {
            if (!node) return
            map_container_ref.current = node

            const map = new maplibregl.Map({
                container: node,
                style: MAP_STYLE,
                center: INITIAL_CENTER,
                zoom: INITIAL_ZOOM,
                fadeDuration: 0,
                attributionControl: false
            })
            map_instance_ref.current = map

            map.on("style.load", () => {
                map.addSource(SOURCE_ID, { type: "geojson", data: { type: "FeatureCollection", features: [] } })

                /* oxlint-disable local/no-raw-colors -- MapLibre paint cannot resolve CSS variables; dark mode is a canvas filter */
                map.addLayer({
                    id: LAYER_HALO_ID,
                    type: "circle",
                    source: SOURCE_ID,
                    paint: {
                        "circle-radius": ["case", ["get", "is_selected"], 16, ["get", "is_current_location"], 15, 0],
                        "circle-color": ["case", ["get", "is_current_location"], "#888888", "#60a5fa"],
                        "circle-opacity": ["case", ["get", "is_selected"], 0.24, ["get", "is_current_location"], 0.2, 0]
                    }
                })

                map.addLayer({
                    id: LAYER_CIRCLES_ID,
                    type: "circle",
                    source: SOURCE_ID,
                    paint: {
                        "circle-radius": ["case", ["get", "is_selected"], 8.5, ["get", "is_current_location"], 6.5, 6],
                        "circle-color": ["case", ["get", "is_current_location"], "#666666", "#60a5fa"],
                        "circle-stroke-width": ["case", ["get", "is_selected"], 3, 2.25],
                        "circle-stroke-color": "#ffffff"
                    }
                })

                map.addLayer({
                    id: LAYER_LABELS_ID,
                    type: "symbol",
                    source: SOURCE_ID,
                    layout: {
                        "text-field": ["get", "label"],
                        "text-font": ["Noto Sans Regular"],
                        "text-size": ["case", ["get", "is_selected"], 12, 11],
                        "text-offset": [0, 1.45],
                        "text-anchor": "top",
                        "text-optional": true
                    },
                    paint: {
                        "text-color": "#222222",
                        "text-halo-color": "#ffffff",
                        "text-halo-width": 1.6
                    }
                })
                /* oxlint-enable local/no-raw-colors */

                sync_markers(map)
                try_fulfill_focus(map)
                try_initial_fit(map, 0)
            })

            const handle_feature_click = (event: maplibregl.MapLayerMouseEvent) => {
                const feature = event.features?.[0]
                if (!feature) return
                const address = feature.properties?.address
                const is_current_location = Boolean(feature.properties?.is_current_location)
                if (is_current_location || typeof address !== "string" || !address) return
                network_controller.focus_node(address)
            }

            map.on("click", LAYER_CIRCLES_ID, handle_feature_click)
            map.on("click", LAYER_LABELS_ID, handle_feature_click)

            map.on("click", (event) => {
                const hits = map.queryRenderedFeatures(event.point, {
                    layers: [LAYER_CIRCLES_ID, LAYER_LABELS_ID].filter((id) => Boolean(map.getLayer(id)))
                })
                if (hits.length === 0) {
                    network_controller.select_node(null)
                    set_is_drawer_expanded(false)
                }
            })

            const set_pointer_cursor = () => {
                map.getCanvas().style.cursor = "pointer"
            }
            const clear_pointer_cursor = () => {
                map.getCanvas().style.cursor = ""
            }
            map.on("mouseenter", LAYER_CIRCLES_ID, set_pointer_cursor)
            map.on("mouseleave", LAYER_CIRCLES_ID, clear_pointer_cursor)
            map.on("mouseenter", LAYER_LABELS_ID, set_pointer_cursor)
            map.on("mouseleave", LAYER_LABELS_ID, clear_pointer_cursor)

            const sync_compass = () => {
                const bearing = map.getBearing()
                const pitch = map.getPitch()
                const next_rotated = Math.abs(bearing) > 1 || pitch > 1
                if (compass_icon_ref.current) {
                    compass_icon_ref.current.style.transform = `rotate(${-bearing}deg)`
                }
                if (next_rotated !== is_rotated_ref.current) {
                    is_rotated_ref.current = next_rotated
                    set_is_rotated(next_rotated)
                }
            }
            map.on("rotate", sync_compass)
            map.on("pitch", sync_compass)

            const mark_user_camera_interaction = (event: { originalEvent?: unknown }) => {
                if (event.originalEvent) {
                    has_initial_fit_ref.current = true
                }
            }
            map.on("dragstart", mark_user_camera_interaction)
            map.on("zoomstart", mark_user_camera_interaction)

            map.on("load", () => {
                try_fulfill_focus(map)
                try_initial_fit(map, 0)
            })

            const handle_locations_change = () => {
                if (map.isStyleLoaded()) {
                    sync_markers(map)
                    try_fulfill_focus(map)
                    try_initial_fit(map, 500)
                }
            }

            const handle_focus_event = () => {
                try_fulfill_focus(map)
            }

            network_controller.addEventListener("locations", handle_locations_change)
            network_controller.addEventListener("focus", handle_focus_event)

            const resize_observer = new ResizeObserver(() => {
                if (node.clientWidth === 0 || node.clientHeight === 0) return
                map.resize()
                try_fulfill_focus(map)
                try_initial_fit(map, 0)
            })
            resize_observer.observe(node)

            return () => {
                resize_observer.disconnect()
                network_controller.removeEventListener("locations", handle_locations_change)
                network_controller.removeEventListener("focus", handle_focus_event)
                if (copy_timer_ref.current !== null) {
                    clearTimeout(copy_timer_ref.current)
                    copy_timer_ref.current = null
                }
                map.remove()
                if (map_instance_ref.current === map) {
                    map_instance_ref.current = null
                }
                if (map_container_ref.current === node) {
                    map_container_ref.current = null
                }
            }
        },
        [sync_markers, try_fulfill_focus, try_initial_fit]
    )

    const handle_locate_me = useCallback(async () => {
        const map = map_instance_ref.current
        if (!map) return
        has_initial_fit_ref.current = true

        if (current_location_ref.current) {
            network_controller.select_node(null)
            map.flyTo({
                center: current_location_ref.current,
                zoom: 11,
                padding: CAMERA_PADDING,
                duration: 700,
                essential: true
            })
            return
        }

        set_is_locating(true)
        try {
            const [latitude, longitude] = await get_coords()
            if (map_instance_ref.current !== map) return
            current_location_ref.current = [longitude, latitude]
            if (map.isStyleLoaded()) {
                sync_markers(map)
            }
            network_controller.select_node(null)
            map.flyTo({
                center: [longitude, latitude],
                zoom: 11,
                padding: CAMERA_PADDING,
                duration: 700,
                essential: true
            })
        } catch {
            // Location unavailable
        } finally {
            set_is_locating(false)
        }
    }, [sync_markers])

    const handle_fit_all = useCallback(() => {
        const map = map_instance_ref.current
        if (!map) return
        has_initial_fit_ref.current = true
        network_controller.select_node(null)
        set_is_drawer_expanded(false)
        fit_all_nodes(map, 750)
    }, [fit_all_nodes])

    const handle_reset_north = useCallback(() => {
        const map = map_instance_ref.current
        if (!map) return
        map.easeTo({ bearing: 0, pitch: 0, duration: 350 })
    }, [])

    const online_nodes = MONITORED_NODES.filter((node) => {
        const response = network_state.records[node.address]
        return response?.latitude != null && response.longitude != null
    })

    const online_latencies = MONITORED_NODES.map((node) => network_state.records[node.address]?.latency).filter(
        (value): value is number => value !== undefined
    )
    const min_latency = online_latencies.length > 0 ? Math.min(...online_latencies) : null

    const selected_node =
        network_state.selected_address !== null
            ? (MONITORED_NODES.find((node) => node.address === network_state.selected_address) ?? null)
            : null
    const selected_response = selected_node ? network_state.records[selected_node.address] : undefined
    const selected_dns = selected_node ? network_state.dns_records[selected_node.address] : undefined
    const selected_resolved_ips = selected_dns ? [...selected_dns.ipv4, ...selected_dns.ipv6] : []
    const selected_airport = selected_response?.colo ? get_airport_by_iata(selected_response.colo) : null

    const handle_step_selected = useCallback(
        (direction: -1 | 1) => {
            const pool = online_nodes.length > 0 ? online_nodes : MONITORED_NODES
            if (pool.length === 0) return
            const current_index = pool.findIndex((node) => node.address === network_state.selected_address)
            const next_index = current_index < 0 ? 0 : (current_index + direction + pool.length) % pool.length
            network_controller.focus_node(pool[next_index].address)
        },
        [network_state.selected_address, online_nodes]
    )

    return (
        <div className={join_classes("relative h-full w-full overflow-hidden", className)}>
            <div className="h-full w-full" ref={attach_map} />

            {/* Top-Right Floating Control Stack (iOS Maps style) */}
            <div
                className="pointer-events-auto absolute right-3 top-[calc(var(--ui-safe-top)+12px)] z-10 flex flex-col gap-2"
                role="group"
                aria-label="Map controls"
            >
                <Button
                    motion="glass"
                    click_effect={button_effects.bounce(1, 1.15)}
                    onClick={handle_locate_me}
                    aria-label="Center on my location"
                    title="My Location"
                    className={MAP_CONTROL_BUTTON_CLASS}
                >
                    <Navigation
                        className={join_classes("size-[18px]", is_locating && "opacity-45")}
                        aria-hidden="true"
                    />
                </Button>
                <Button
                    motion="glass"
                    click_effect={button_effects.bounce(1, 1.15)}
                    onClick={handle_fit_all}
                    aria-label="Fit all nodes"
                    title="Fit All Nodes"
                    className={MAP_CONTROL_BUTTON_CLASS}
                >
                    <Maximize2 className="size-[18px]" aria-hidden="true" />
                </Button>
                {is_rotated && (
                    <Button
                        motion="glass"
                        onClick={handle_reset_north}
                        aria-label="Reset north"
                        title="Reset North"
                        className={MAP_CONTROL_BUTTON_CLASS}
                    >
                        <Compass
                            ref={compass_icon_ref}
                            className="size-[18px] transition-transform duration-75"
                            aria-hidden="true"
                        />
                    </Button>
                )}
            </div>

            {/* Bottom Floating Sheet / Place Card (iOS Maps style, docked above floating tab bar) */}
            <div className="pointer-events-none absolute inset-x-3 bottom-[calc(var(--ui-safe-bottom)+96px)] z-10 sm:left-4 sm:right-auto sm:w-96">
                <div className="pointer-events-auto overflow-hidden rounded-[22px] border border-ui-border bg-ui-surface-elevated shadow-ui-elevated backdrop-blur-md">
                    <div className="flex justify-center pt-2 pb-1">
                        <span className="h-1 w-9 rounded-full bg-ui-fill-strong" aria-hidden="true" />
                    </div>

                    {selected_node ? (
                        <div>
                            <div className="flex items-start justify-between gap-2.5 px-4 pt-0.5 pb-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <span
                                            aria-hidden="true"
                                            className={join_classes(
                                                "size-1.5 shrink-0 rounded-full bg-current",
                                                get_latency_tone_class(selected_response?.latency)
                                            )}
                                        />
                                        <Text as="div" variant="caption" tone="secondary" truncate>
                                            {selected_node.host}
                                        </Text>
                                    </div>
                                    <Text as="h2" variant="title" weight="semibold" truncate className="mt-0.5">
                                        {selected_airport?.city ?? selected_response?.colo ?? selected_node.host}
                                    </Text>
                                    {selected_airport?.name && (
                                        <Text as="div" variant="footnote" tone="tertiary" truncate className="mt-0.5">
                                            {selected_airport.name}
                                        </Text>
                                    )}
                                </div>

                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        shape="pill"
                                        motion="rubber"
                                        click_effect={button_effects.nudge(-4, 0)}
                                        onClick={() => handle_step_selected(-1)}
                                        aria-label="Previous node"
                                        className="size-7 bg-ui-fill-subtle text-ui-label-secondary hover:bg-ui-fill-hover hover:text-ui-label active:bg-ui-fill-active"
                                    >
                                        <ChevronLeft className="size-4" aria-hidden="true" />
                                    </Button>
                                    <Button
                                        shape="pill"
                                        motion="rubber"
                                        click_effect={button_effects.nudge(4, 0)}
                                        onClick={() => handle_step_selected(1)}
                                        aria-label="Next node"
                                        className="size-7 bg-ui-fill-subtle text-ui-label-secondary hover:bg-ui-fill-hover hover:text-ui-label active:bg-ui-fill-active"
                                    >
                                        <ChevronRight className="size-4" aria-hidden="true" />
                                    </Button>
                                    <Button
                                        shape="pill"
                                        motion="rubber"
                                        onClick={() => network_controller.select_node(null)}
                                        aria-label="Close node details"
                                        className="size-7 bg-ui-fill-subtle text-ui-label-secondary hover:bg-ui-fill-hover hover:text-ui-label active:bg-ui-fill-active"
                                    >
                                        <X className="size-4" aria-hidden="true" />
                                    </Button>
                                </div>
                            </div>

                            <div className="grid grid-cols-4 border-t border-ui-separator divide-x divide-ui-separator">
                                <div className="px-3 py-2.5">
                                    <Text as="div" variant="overline" tone="tertiary">
                                        Latency
                                    </Text>
                                    <Text as="div" variant="callout" weight="semibold" mono className="mt-0.5">
                                        {selected_response?.latency !== undefined
                                            ? `${selected_response.latency} ms`
                                            : "--"}
                                    </Text>
                                </div>
                                <div className="px-3 py-2.5">
                                    <Text as="div" variant="overline" tone="tertiary">
                                        Colo
                                    </Text>
                                    <Text as="div" variant="callout" weight="semibold" mono className="mt-0.5">
                                        {selected_response?.colo || "--"}
                                    </Text>
                                </div>
                                <div className="px-3 py-2.5">
                                    <Text as="div" variant="overline" tone="tertiary">
                                        Loc
                                    </Text>
                                    <Text as="div" variant="callout" weight="semibold" mono className="mt-0.5">
                                        {selected_response?.loc || "--"}
                                    </Text>
                                </div>
                                <div className="px-3 py-2.5">
                                    <Text as="div" variant="overline" tone="tertiary">
                                        Warp
                                    </Text>
                                    <Text
                                        as="div"
                                        variant="callout"
                                        weight="semibold"
                                        mono
                                        className="mt-0.5 uppercase"
                                    >
                                        {selected_response?.warp || "--"}
                                    </Text>
                                </div>
                            </div>

                            <div className="border-t border-ui-separator divide-y divide-ui-separator">
                                <div className="flex items-start justify-between gap-3 px-4 py-2">
                                    <Text as="span" variant="overline" tone="tertiary" className="mt-1 shrink-0">
                                        DNS
                                    </Text>
                                    <div className="flex min-w-0 flex-wrap justify-end gap-1.5">
                                        {selected_resolved_ips.length > 0 ? (
                                            selected_resolved_ips.map((ip) => {
                                                const is_copied = copied_value === ip
                                                return (
                                                    <Button
                                                        key={ip}
                                                        onClick={() => handle_copy_value(ip)}
                                                        className="max-w-full gap-1 rounded-md bg-ui-fill-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ui-label hover:bg-ui-fill-hover active:bg-ui-fill-active"
                                                    >
                                                        <span className="truncate">{ip}</span>
                                                        {is_copied ? (
                                                            <Check className="size-3 shrink-0" aria-hidden="true" />
                                                        ) : (
                                                            <Copy
                                                                className="size-3 shrink-0 text-ui-label-tertiary"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                    </Button>
                                                )
                                            })
                                        ) : (
                                            <Text as="span" variant="footnote" tone="tertiary" mono>
                                                --
                                            </Text>
                                        )}
                                    </div>
                                </div>

                                {selected_response?.ip && (
                                    <button
                                        type="button"
                                        onClick={() => handle_copy_value(selected_response.ip)}
                                        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left transition-colors hover:bg-ui-fill-faint active:bg-ui-fill-subtle"
                                    >
                                        <Text as="span" variant="overline" tone="tertiary" className="shrink-0">
                                            Trace IP
                                        </Text>
                                        <span className="flex min-w-0 items-center gap-1.5">
                                            <Text as="span" variant="footnote" tone="secondary" mono truncate>
                                                {selected_response.ip}
                                            </Text>
                                            {copied_value === selected_response.ip ? (
                                                <Check className="size-3 shrink-0 text-ui-label" aria-hidden="true" />
                                            ) : (
                                                <Copy
                                                    className="size-3 shrink-0 text-ui-label-tertiary"
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </span>
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div>
                            <button
                                type="button"
                                onClick={() => set_is_drawer_expanded((prev) => !prev)}
                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 pt-0.5 pb-2.5 text-left"
                            >
                                <div className="flex min-w-0 items-baseline gap-2">
                                    <Text as="span" variant="headline" weight="semibold">
                                        Nodes
                                    </Text>
                                    <Text as="span" variant="caption" tone="secondary" mono>
                                        {online_latencies.length}/{MONITORED_NODES.length}
                                        {min_latency !== null ? ` · ${min_latency} ms` : ""}
                                    </Text>
                                </div>
                                {is_drawer_expanded ? (
                                    <ChevronDown
                                        className="size-4 shrink-0 text-ui-label-secondary"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <ChevronUp className="size-4 shrink-0 text-ui-label-secondary" aria-hidden="true" />
                                )}
                            </button>

                            {is_drawer_expanded ? (
                                <List
                                    inset={false}
                                    className="max-h-[40dvh] overflow-y-auto border-t border-ui-separator"
                                >
                                    {MONITORED_NODES.map((node) => {
                                        const response = network_state.records[node.address]
                                        const dns_record = network_state.dns_records[node.address]
                                        const primary_ip = dns_record?.ipv4[0] ?? dns_record?.ipv6[0]
                                        const airport = response?.colo ? get_airport_by_iata(response.colo) : null
                                        const primary_title = airport?.city ?? response?.colo ?? node.host
                                        const subtitle_parts = [
                                            primary_title !== node.host ? node.host : null,
                                            primary_ip
                                        ].filter(Boolean)

                                        return (
                                            <button
                                                key={node.address}
                                                type="button"
                                                onClick={() => network_controller.focus_node(node.address)}
                                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-ui-fill-subtle active:bg-ui-fill-active"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <span
                                                        aria-hidden="true"
                                                        className={join_classes(
                                                            "size-1.5 shrink-0 rounded-full bg-current",
                                                            get_latency_tone_class(response?.latency)
                                                        )}
                                                    />
                                                    <div className="min-w-0">
                                                        <Text as="div" variant="callout" weight="medium" truncate>
                                                            {primary_title}
                                                        </Text>
                                                        <Text
                                                            as="div"
                                                            variant="footnote"
                                                            tone="secondary"
                                                            mono={subtitle_parts.length === 1 && Boolean(primary_ip)}
                                                            truncate
                                                        >
                                                            {subtitle_parts.length > 0
                                                                ? subtitle_parts.join(" · ")
                                                                : "--"}
                                                        </Text>
                                                    </div>
                                                </div>
                                                <Text
                                                    as="span"
                                                    variant="callout"
                                                    mono
                                                    tone="secondary"
                                                    className="shrink-0"
                                                >
                                                    {response?.latency !== undefined ? `${response.latency} ms` : "--"}
                                                </Text>
                                            </button>
                                        )
                                    })}
                                </List>
                            ) : (
                                <div className="flex gap-1.5 overflow-x-auto px-4 pb-3 no-scrollbar">
                                    {MONITORED_NODES.map((node) => {
                                        const response = network_state.records[node.address]
                                        const airport = response?.colo ? get_airport_by_iata(response.colo) : null
                                        const primary_title = airport?.city ?? response?.colo ?? node.host
                                        return (
                                            <Button
                                                key={node.address}
                                                onClick={() => network_controller.focus_node(node.address)}
                                                className="shrink-0 rounded-2xl border border-ui-separator bg-ui-fill-subtle px-3 py-1.5 hover:bg-ui-fill-hover active:bg-ui-fill-active"
                                            >
                                                <span className="flex flex-col text-left">
                                                    <span className="flex items-center gap-1.5 text-xs leading-tight">
                                                        <span
                                                            aria-hidden="true"
                                                            className={join_classes(
                                                                "size-1.5 shrink-0 rounded-full bg-current",
                                                                get_latency_tone_class(response?.latency)
                                                            )}
                                                        />
                                                        <span className="font-medium text-ui-label">
                                                            {primary_title}
                                                        </span>
                                                        <span className="font-mono tabular-nums text-ui-label-secondary">
                                                            {response?.latency !== undefined
                                                                ? `${response.latency}ms`
                                                                : "--"}
                                                        </span>
                                                    </span>
                                                    {primary_title !== node.host && (
                                                        <span className="mt-0.5 pl-3 text-[10px] leading-tight text-ui-label-tertiary">
                                                            {node.host}
                                                        </span>
                                                    )}
                                                </span>
                                            </Button>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

export { MapScreen }
