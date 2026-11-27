class_name WispSocket
extends Node2D
## A place Wisp can dwell to give power. Emits `powered_changed`.

signal powered_changed(on: bool)

@export var snap_radius := 150.0
@export var ignore_leash := false
@export var latch := false        # stays powered after Wisp leaves
@export var direct := true        # can be targeted by tapping (false: reached via conduit)
var enabled := true
var occupied := false
var powered := false
var crystal: Sprite2D             # glow that lights up when powered
var lamp: PointLight2D
var hint_glow: Sprite2D           # subtle pulse inviting Wisp


func _ready() -> void:
	add_to_group("wisp_socket")
	crystal = Art.glow(Art.WISP_CYAN, 60, 1.4)
	crystal.modulate.a = 0.0
	add_child(crystal)
	hint_glow = Art.glow(Art.WISP_CYAN, 46, 0.6)
	add_child(hint_glow)
	lamp = Art.light(Art.WISP_CYAN, 260, 0.0)
	add_child(lamp)


func wants_wisp() -> bool:
	return enabled and not occupied


func accept_wisp(_w: Node) -> void:
	occupied = true
	_set_powered(true)


func release_wisp(_w: Node) -> void:
	occupied = false
	if not latch:
		_set_powered(false)


func force_power(on: bool) -> void:
	_set_powered(on)


func _set_powered(on: bool) -> void:
	if on == powered:
		return
	powered = on
	var t := create_tween().set_parallel()
	t.tween_property(crystal, "modulate:a", 1.0 if on else 0.0, 0.5)
	t.tween_property(lamp, "energy", 1.1 if on else 0.0, 0.5)
	Sfx.play("power_on" if on else "power_off", -6)
	powered_changed.emit(on)


func _process(_d: float) -> void:
	var visible_invite: bool = enabled and direct and not occupied and not powered and Game.wisp and Game.wisp.call("is_active")
	var a := (0.35 + 0.35 * sin(Time.get_ticks_msec() * 0.004)) if visible_invite else 0.0
	hint_glow.modulate.a = lerpf(hint_glow.modulate.a, a, 0.1)
