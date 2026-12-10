export function get_coords() {
    return new Promise<[number, number]>((resolve, reject) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
            reject(new Error("Geolocation unavailable"))
            return
        }
        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve([position.coords.latitude, position.coords.longitude])
            },
            (error) => {
                reject(error)
            }
        )
    })
}
