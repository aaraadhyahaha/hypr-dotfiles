-- Look & layouts: https://wiki.hypr.land/Configuring/Basics/Variables/

-- grayscale persists in ~/.cache/grayscale ("1"/"0", written by the AGS Control Center),
-- so a config reload or reboot keeps it
local home = os.getenv("HOME")
local function grayscale_on()
    local f = io.open(home .. "/.cache/grayscale", "r")
    if not f then return false end
    local v = f:read("*l")
    f:close()
    return v == "1"
end

hl.config({
    general = {
        gaps_in     = 6,
        gaps_out    = 12,
        border_size = 0,

        -- Borders are 0px, so edges are grabbed in the gap
        resize_on_border        = true,
        extend_border_grab_area = 15,
        hover_icon_on_border    = true,

        allow_tearing = false,
        layout        = "dwindle",
    },

    decoration = {
        rounding       = 10,
        rounding_power = 2,

        screen_shader = grayscale_on() and (home .. "/.config/hypr/shaders/grayscale.frag") or "",

        active_opacity   = 0.9,
        inactive_opacity = 0.8,

        shadow = {
            enabled      = true,
            range        = 12,
            render_power = 3,
            color        = 0xee1a1a1a,
        },

        blur = {
            enabled           = true,
            size              = 8,
            passes            = 3,
            vibrancy          = 0.2,
            noise             = 0.01,
            new_optimizations = true,
        },
    },

    dwindle   = { preserve_split = true },
    master    = { new_status = "master" },
    scrolling = { fullscreen_on_one_column = true },

    -- direct scanout for games only (2): fullscreen game frames skip compositing
    render = { direct_scanout = 2 },

    misc = {
        -- awww paints the wallpaper; don't sample Hyprland's own logo texture beneath it
        force_default_wallpaper  = 0,
        disable_hyprland_logo    = true,
        disable_splash_rendering = true,
        background_color         = "rgb(000000)", -- until the lock screen or awww is there: black, as the startup scene
    },
})
