import type { CFResponseObject } from "@core/cf_checker"
import { get_ip, ping_cf } from "@core/cf_checker"
import type { DnsResolveResult } from "@core/dns"
import { resolve_dns_doh } from "@core/dns"
import { BaseController } from "@/infra"

export interface MonitoredNode {
    address: string
    host: string
}

export interface NetworkFocusRequest {
    address: string
    seq: number
}

export interface NetworkControllerState {
    ipv4: string
    ipv6: string
    records: Record<string, CFResponseObject | undefined>
    dns_records: Record<string, DnsResolveResult | undefined>
    selected_address: string | null
    focus_request: NetworkFocusRequest | null
}

export const MONITORED_ADDRESSES: readonly string[] = [
    "https://gcore.xsolutiontech.com/",
    "https://ipv6.xsolutiontech.com/",
    "https://ztvi.xsolutiontech.com/",
    "https://hetzner.xsolutiontech.com/",
    "https://eo.xsolutiontech.com/",
    "https://wz.xsolutiontech.com/",
    "https://us.xsolutiontech.com/",
    "https://us2.xsolutiontech.com/",
    "https://hk.xsolutiontech.com/",
    "https://eu.xsolutiontech.com/"
]

export const MONITORED_NODES: readonly MonitoredNode[] = MONITORED_ADDRESSES.map((address) => ({
    address,
    host: new URL(address).host
}))

const POLL_INTERVAL_MS = 1000
const DNS_REFRESH_INTERVAL_MS = 60_000
const PING_TIMEOUT_MS = 5000
const DNS_TIMEOUT_MS = 5000

const INITIAL_NETWORK_STATE: NetworkControllerState = {
    ipv4: "",
    ipv6: "",
    records: {},
    dns_records: {},
    selected_address: null,
    focus_request: null
}

function did_location_change(prev: CFResponseObject | undefined, next: CFResponseObject): boolean {
    return prev?.latitude !== next.latitude || prev?.longitude !== next.longitude || prev?.colo !== next.colo
}

function are_dns_results_equal(prev: DnsResolveResult | undefined, next: DnsResolveResult): boolean {
    if (!prev) return false
    if (prev.ipv4.length !== next.ipv4.length || prev.ipv6.length !== next.ipv6.length) return false
    for (let i = 0; i < prev.ipv4.length; i += 1) {
        if (prev.ipv4[i] !== next.ipv4[i]) return false
    }
    for (let i = 0; i < prev.ipv6.length; i += 1) {
        if (prev.ipv6[i] !== next.ipv6[i]) return false
    }
    return true
}

class NetworkController extends BaseController<NetworkControllerState, "change" | "locations" | "focus"> {
    protected override _state: NetworkControllerState = INITIAL_NETWORK_STATE

    private subscriber_count = 0
    private poll_timer: ReturnType<typeof setInterval> | null = null
    private dns_timer: ReturnType<typeof setInterval> | null = null
    private session_id = 0
    private focus_seq = 0

    public acquire(): () => void {
        this.subscriber_count += 1
        if (this.subscriber_count === 1) {
            this.start_polling()
        }

        let released = false
        return () => {
            if (released) return
            released = true
            this.subscriber_count = Math.max(0, this.subscriber_count - 1)
            if (this.subscriber_count === 0) {
                this.stop_polling()
            }
        }
    }

    public select_node(address: string | null): void {
        if (this._state.selected_address === address) return
        this.update_state({ selected_address: address })
        this.dispatchEvent(new Event("locations"))
    }

    public focus_node(address: string): void {
        this.focus_seq += 1
        const focus_request: NetworkFocusRequest = {
            address,
            seq: this.focus_seq
        }
        const selection_changed = this._state.selected_address !== address
        this.update_state({
            selected_address: address,
            focus_request
        })
        if (selection_changed) {
            this.dispatchEvent(new Event("locations"))
        }
        this.dispatchEvent(new CustomEvent<NetworkFocusRequest>("focus", { detail: focus_request }))
    }

    private start_polling(): void {
        this.session_id += 1
        const current_session = this.session_id

        get_ip().then((ip) => {
            if (this.session_id !== current_session || !ip) return
            this.update_state({ ipv4: ip.trim() })
        })

        get_ip("https://6.ident.me").then((ip) => {
            if (this.session_id !== current_session || !ip) return
            this.update_state({ ipv6: ip.trim() })
        })

        this.resolve_all_dns(current_session)
        this.dns_timer = setInterval(() => {
            this.resolve_all_dns(current_session)
        }, DNS_REFRESH_INTERVAL_MS)

        this.ping_all(current_session)
        this.poll_timer = setInterval(() => {
            this.ping_all(current_session)
        }, POLL_INTERVAL_MS)
    }

    private stop_polling(): void {
        this.session_id += 1
        if (this.poll_timer !== null) {
            clearInterval(this.poll_timer)
            this.poll_timer = null
        }
        if (this.dns_timer !== null) {
            clearInterval(this.dns_timer)
            this.dns_timer = null
        }
    }

    private resolve_all_dns(session_id: number): void {
        for (const node of MONITORED_NODES) {
            resolve_dns_doh(node.host, DNS_TIMEOUT_MS).then((dns_result) => {
                if (this.session_id !== session_id) return
                const prev = this._state.dns_records[node.address]
                if (are_dns_results_equal(prev, dns_result)) return
                this.update_state({
                    dns_records: {
                        ...this._state.dns_records,
                        [node.address]: dns_result
                    }
                })
            })
        }
    }

    private ping_all(session_id: number): void {
        for (const address of MONITORED_ADDRESSES) {
            ping_cf({ address, timeout: PING_TIMEOUT_MS })
                .catch(() => null)
                .then((response) => {
                    if (this.session_id !== session_id || !response) return
                    const prev = this._state.records[address]
                    const next_records = {
                        ...this._state.records,
                        [address]: response
                    }
                    const locations_changed = did_location_change(prev, response)
                    this.update_state({ records: next_records })
                    if (locations_changed) {
                        this.dispatchEvent(new Event("locations"))
                    }
                })
        }
    }
}

export const network_controller = new NetworkController()
