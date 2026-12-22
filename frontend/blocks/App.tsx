import "./globals.css"
import { useState } from "react"
import { Activity, Map as MapIcon } from "lucide-react"
import { ScreenSwitcher } from "@/components"
import { LaunchAnimation } from "./LaunchAnimation"
import { StatusScreen } from "./status"
import { MapScreen } from "./map"

type ActiveScreen = "status" | "map"

export function App() {
    const [active_screen, set_active_screen] = useState<ActiveScreen>("status")
    const [show_launch_animation, set_show_launch_animation] = useState(true)

    return (
        <>
            <div {...(show_launch_animation ? { inert: true } : {})}>
                <ScreenSwitcher<ActiveScreen>
                    id="network_checker_screen_switcher"
                    toolbar_layout="bottom-floating"
                    toolbar_hidden={show_launch_animation}
                    active_screen_id={active_screen}
                    on_screen_change={set_active_screen}
                    keep_alive_default={true}
                    screens={[
                        {
                            id: "status",
                            icon: <Activity className="size-5" />,
                            label: "Status",
                            content: <StatusScreen />
                        },
                        {
                            id: "map",
                            icon: <MapIcon className="size-5" />,
                            label: "Map",
                            keep_alive: true,
                            swipe_enabled: false,
                            overscroll_enabled: false,
                            content: (
                                <div className="-mt-[var(--ui-safe-top)] h-dvh w-full overflow-hidden">
                                    <MapScreen className="h-full w-full" />
                                </div>
                            )
                        }
                    ]}
                />
            </div>

            {show_launch_animation && <LaunchAnimation on_finish={() => set_show_launch_animation(false)} />}
        </>
    )
}
