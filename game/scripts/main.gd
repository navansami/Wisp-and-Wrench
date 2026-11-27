extends Node2D
## Entry point: builds the level and HUD, shows the title.
##
## Dev capture (after `--`):  shot=out.png  at=3500  flags=lantern_fixed,bridge_done
##   delay=3  wisp=x,y  restore=1   → jumps there, waits, saves a screenshot, quits.

var level: LevelMossbound
var hud: Hud


func _ready() -> void:
	hud = Hud.new()
	level = LevelMossbound.new()
	level.hud = hud
	add_child(level)
	add_child(hud)
	hud.start_requested.connect(level.begin)
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	if args.has("autoplay"):
		var bot = load("res://scripts/dev/autoplay.gd").new()
		add_child(bot)
		bot.run(level)
	elif args.has("shot"):
		_capture(args)
	else:
		level.show_title()


func _capture(args: Dictionary) -> void:
	Game.reset_progress()
	if args.has("title"):
		level.show_title()
	else:
		Game.flags["woke"] = true
		for f in String(args.get("flags", "")).split(",", false):
			Game.flags[f] = true
		Game.checkpoint = Vector2(float(args.get("at", "300")), float(args.get("y", "-90")) - 10)
		Game.save_game()
		hud.title_open = false
		hud.fade_in(0.01)
		level.begin(true)
		if args.has("restore"):
			Game.restore_range(-500, 12500)
		if args.has("wisp"):
			var p := String(args.wisp).split(",")
			level.wisp.appear(Vector2(float(p[0]), float(p[1])))
			level.wisp.state = Wisp.State.HOVER
			level.wisp.target = Vector2(float(p[0]), float(p[1]))
	await get_tree().create_timer(float(args.get("delay", "3"))).timeout
	print("DBG wrench=", level.wrench.global_position, " cam=", level.cam.global_position, " lift=", level.lift.position)
	var img := get_viewport().get_texture().get_image()
	img.save_png(String(args.shot))
	Game.reset_progress()
	get_tree().quit()
