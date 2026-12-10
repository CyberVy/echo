const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query"
const DNS_TYPE_A = 1
const DNS_TYPE_AAAA = 28

type DohAnswer = {
    type?: number
    data?: string
}

type DohResponse = {
    Status?: number
    Answer?: DohAnswer[]
}

export type DnsResolveResult = {
    ipv4: string[]
    ipv6: string[]
}

async function query_doh_records(
    host: string,
    record_type: "A" | "AAAA",
    expected_type_code: 1 | 28,
    timeout: number
): Promise<string[]> {
    const url = new URL(DOH_ENDPOINT)
    url.searchParams.set("name", host)
    url.searchParams.set("type", record_type)

    let timeout_id: ReturnType<typeof setTimeout> | null = null
    const timeout_promise = new Promise<null>((resolve) => {
        timeout_id = setTimeout(() => {
            timeout_id = null
            resolve(null)
        }, timeout)
    })

    try {
        const response = await Promise.race([
            fetch(url, { headers: { accept: "application/dns-json" } }).catch(() => null),
            timeout_promise
        ])
        if (!(response instanceof Response) || !response.ok) return []

        const payload = (await response.json()) as DohResponse
        if (payload.Status !== 0 || !Array.isArray(payload.Answer)) return []

        const unique_ips = new Set<string>()
        for (const answer of payload.Answer) {
            if (answer.type === expected_type_code && typeof answer.data === "string" && answer.data.length > 0) {
                unique_ips.add(answer.data)
            }
        }
        return Array.from(unique_ips)
    } catch {
        return []
    } finally {
        if (timeout_id !== null) {
            clearTimeout(timeout_id)
        }
    }
}

export async function resolve_dns_doh(host: string, timeout = 5000): Promise<DnsResolveResult> {
    const [ipv4, ipv6] = await Promise.all([
        query_doh_records(host, "A", DNS_TYPE_A, timeout),
        query_doh_records(host, "AAAA", DNS_TYPE_AAAA, timeout)
    ])
    return { ipv4, ipv6 }
}
