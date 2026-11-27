extends Node
## Dev-only bot that plays Chapter One with real inputs to prove it's completable.
## Run:  godot --headless -- autoplay   (prints PASS/FAIL per beat, exits 0 on success)

var level: LevelMossbound
var w: Wrench
var failures := 0
var _t0 := 0


func run(lv: LevelMossbound) -> void:
	level = lv
	w = lv.wrench
	Engine.time_scale = 2.0
	_t0 = Time.get_ticks_msec()
	await _wait(0.5)
	Game.reset_progress()
	level.begin(false)
	await _wait(4.5)                       # wake-up cutscene
	_check("woke & controllable", w.awake and not Game.input_locked)

	# --- Forgotten Lantern: crate → ledge → gear
	await walk_to(2160)
	Input.action_press("interact")
	await _wait(0.1)
	_check("grabbed crate", w.grabbed != null)
	await walk_to(2590, true)              # keep holding interact: push
	Input.action_release("interact")
	await _wait(0.3)
	var crate := _first(Crate) as Node2D
	print("  dbg crate=", crate.global_position, " wrench=", w.global_position)
	await jump_toward(2700, 0.25)          # onto crate
	print("  dbg after jump wrench=", w.global_position, " floor=", w.is_on_floor())
	await _wait(0.4)
	await jump_toward(2900, 0.5)           # crate → ledge
	await walk_to(3070)
	await _wait(0.4)
	_check("picked up gear", Game.has_gear)
	await walk_to(3560)
	Input.action_press("interact")
	await _wait(2.2)
	Input.action_release("interact")
	_check("lantern repaired", Game.has_flag("lantern_fixed"))
	await _wait(8.0)                       # Wisp's arrival cutscene
	_check("Wisp active", level.wisp.is_active() and not Game.input_locked)

	# --- Glyph pit: lead Wisp just ahead of Wrench
	for step in [[3900, Vector2(4140, -200)], [4140, Vector2(4300, -220)], [4430, Vector2(4600, -220)], [4720, Vector2(4850, -200)]]:
		level.wisp.command(step[1])
		await _wait(0.9)
		await hop_to(step[0] + (0 if step[0] == 3900 else 0))
	level.wisp.command(Vector2(4850, -200))
	await _wait(0.6)
	await hop_to(5000)
	_check("crossed glyph pit", w.global_position.x > 4950 and w.global_position.y < 0)

	# --- Gate
	level.wisp.command(level.gate_node.global_position)
	await _wait(4.0)
	_check("gate opened", level.gate.opened)
	level.wisp.recall()
	await walk_to(5740)

	# --- Broken Bridge
	Input.action_press("interact")
	await _wait(0.2)
	Input.action_release("interact")
	await _wait(1.0)
	_check("lever refuses without power", not level.lever.done)
	level.wisp.command(level.bridge_node.global_position)
	await _wait(2.0)
	_check("bridge node powered", level.bridge_node.powered)
	Input.action_press("interact")
	await _wait(0.2)
	Input.action_release("interact")
	await _wait(6.0)
	_check("bridge deployed", Game.has_flag("bridge_done"))
	level.wisp.recall()
	await walk_to(6900)
	_check("crossed bridge", w.global_position.x > 6800 and w.global_position.y < 0)

	# --- Sleeping Garden
	await walk_to(7470)
	Input.action_press("interact")
	await _wait(2.4)
	Input.action_release("interact")
	_check("valve turned", level.valve.is_turned)
	var inlet := _first(ConduitInlet)
	level.wisp.command(inlet.global_position)
	await _wait(5.0)
	_check("pump powered via conduit", level.pump.powered)
	await _wait(6.0)
	_check("fountain flowing", Game.has_flag("garden_done"))
	level.wisp.recall()

	# --- First Beacon
	await walk_to(9820)
	await _wait(0.5)
	level.wisp.command(level.lift.socket.global_position)
	await _wait(6.5)
	_check("lift at top", level.lift.at_top)
	await walk_to(10650)
	_check("on plateau", w.global_position.y < -650)
	level.wisp.command(level.beacon.core.global_position)
	await _wait(2.0)
	await walk_to(level.beacon.key.global_position.x - 20)
	Input.action_press("interact")
	await _wait(2.4)
	Input.action_release("interact")
	await _wait(1.0)
	_check("beacon lit", Game.has_flag("beacon_lit"))

	print("AUTOPLAY %s  (%d failures, %.1fs game time)" % ["PASS" if failures == 0 else "FAIL", failures,
		(Time.get_ticks_msec() - _t0) / 1000.0 * Engine.time_scale])
	Game.reset_progress()
	get_tree().quit(1 if failures else 0)


func _check(label: String, ok: bool) -> void:
	print(("  ok    " if ok else "  FAIL  ") + label + ("" if ok else "   wrench=%s" % w.global_position))
	if not ok:
		failures += 1


func _first(type) -> Node:
	for n in level.world.get_children():
		if is_instance_of(n, type):
			return n
	return null


func _wait(s: float) -> void:
	await get_tree().create_timer(s).timeout


func walk_to(x: float, keep_interact := false, timeout := 12.0) -> void:
	var t := 0.0
	while absf(w.global_position.x - x) > 12 and t < timeout:
		var right := x > w.global_position.x
		Input.action_press("move_right" if right else "move_left")
		Input.action_release("move_left" if right else "move_right")
		# hop small obstacles if stuck
		await get_tree().physics_frame
		t += get_physics_process_delta_time()
		if keep_interact:
			Input.action_press("interact")
	Input.action_release("move_right")
	Input.action_release("move_left")
	await _wait(0.15)


func jump_toward(x: float, hold := 0.3) -> void:
	Input.action_press("jump")
	Input.action_press("move_right" if x > w.global_position.x else "move_left")
	await _wait(hold)
	Input.action_release("jump")
	var t := 0.0
	while not w.is_on_floor() and t < 3.0:
		await get_tree().physics_frame
		t += get_physics_process_delta_time()
	Input.action_release("move_right")
	Input.action_release("move_left")
	await _wait(0.1)


## Walk right, jumping whenever the floor ends ahead.
func hop_to(x: float) -> void:
	var t := 0.0
	Input.action_press("move_right")
	while w.global_position.x < x and t < 8.0:
		if w.is_on_floor():
			var space := w.get_world_2d().direct_space_state
			var q := PhysicsRayQueryParameters2D.create(w.global_position + Vector2(60, -10), w.global_position + Vector2(60, 60), 1)
			if space.intersect_ray(q).is_empty():
				Input.action_press("jump")
		else:
			if w.velocity.y > 0:
				Input.action_release("jump")
		await get_tree().physics_frame
		t += get_physics_process_delta_time()
	Input.action_release("jump")
	Input.action_release("move_right")
	await _wait(0.3)
