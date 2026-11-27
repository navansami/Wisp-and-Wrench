extends Node
## Audio: one-shot sound effects, positional loops and crossfading music.

const SFX_DIR := "res://assets/audio/sfx/"
const MUSIC_DIR := "res://assets/audio/music/"
const POOL := 16

var _cache := {}
var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _music_a: AudioStreamPlayer
var _music_b: AudioStreamPlayer
var _ambience: AudioStreamPlayer
var _current_music := ""


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for bus in ["Music", "SFX"]:
		if AudioServer.get_bus_index(bus) == -1:
			AudioServer.add_bus()
			var i := AudioServer.bus_count - 1
			AudioServer.set_bus_name(i, bus)
			AudioServer.set_bus_send(i, "Master")
	# a little space on effects
	var sfx_i := AudioServer.get_bus_index("SFX")
	if AudioServer.get_bus_effect_count(sfx_i) == 0:
		var rv := AudioEffectReverb.new()
		rv.room_size = 0.55
		rv.wet = 0.12
		rv.dry = 1.0
		AudioServer.add_bus_effect(sfx_i, rv)
	for i in POOL:
		var p := AudioStreamPlayer.new()
		p.bus = "SFX"
		add_child(p)
		_players.append(p)
	_music_a = _make_music_player()
	_music_b = _make_music_player()
	_ambience = _make_music_player()
	Game.apply_settings()


func _make_music_player() -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.bus = "Music"
	add_child(p)
	return p


func _load(path_base: String) -> AudioStream:
	if _cache.has(path_base):
		return _cache[path_base]
	var s: AudioStream = null
	for ext in [".ogg", ".wav"]:
		if ResourceLoader.exists(path_base + ext):
			s = load(path_base + ext)
			break
	_cache[path_base] = s
	return s


func play(sfx_name: String, db := 0.0, pitch := 1.0) -> void:
	var s := _load(SFX_DIR + sfx_name)
	if s == null:
		return
	var p := _players[_next]
	_next = (_next + 1) % POOL
	p.stream = s
	p.volume_db = db
	p.pitch_scale = pitch
	p.play()


## Looping positional sound attached to a node (e.g. fountain water).
func loop_at(sfx_name: String, node: Node2D, db := 0.0) -> void:
	var s := _load(SFX_DIR + sfx_name)
	if s == null:
		return
	if s is AudioStreamOggVorbis:
		s.loop = true
	var p := AudioStreamPlayer2D.new()
	p.stream = s
	p.bus = "SFX"
	p.volume_db = db
	p.max_distance = 1800
	p.attenuation = 1.6
	node.add_child(p)
	p.volume_db = -60
	p.play()
	p.create_tween().tween_property(p, "volume_db", db, 2.0)


func music(track: String, fade := 3.0, db := -4.0) -> void:
	if track == _current_music:
		return
	_current_music = track
	var s := _load(MUSIC_DIR + track)
	if s == null:
		return
	if s is AudioStreamOggVorbis:
		s.loop = true
	var old := _music_a
	_music_a = _music_b
	_music_b = old
	_music_a.stream = s
	_music_a.volume_db = -50
	_music_a.play()
	var t := create_tween().set_parallel()
	t.tween_property(_music_a, "volume_db", db, fade)
	t.tween_property(_music_b, "volume_db", -60, fade)
	t.chain().tween_callback(_music_b.stop)


func ambience(track: String, db := -10.0) -> void:
	var s := _load(MUSIC_DIR + track)
	if s == null:
		return
	if s is AudioStreamOggVorbis:
		s.loop = true
	_ambience.stream = s
	_ambience.volume_db = -50
	_ambience.play()
	create_tween().tween_property(_ambience, "volume_db", db, 4.0)
