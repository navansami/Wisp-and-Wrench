class_name ConduitInlet
extends WispSocket
## A brass pipe mouth. Wisp dives in and travels the conduit to its end socket.

var path: PackedVector2Array     # global points from inlet to the end socket
var end_socket: WispSocket


func _ready() -> void:
	super()
	var ring := Node2D.new()
	ring.draw.connect(func():
		ring.draw_circle(Vector2.ZERO, 24, Color(0.35, 0.27, 0.16))
		ring.draw_arc(Vector2.ZERO, 24, 0, TAU, 32, Color(0.85, 0.66, 0.35), 6, true)
		ring.draw_circle(Vector2.ZERO, 14, Color(0.05, 0.07, 0.08)))
	ring.z_index = -1
	add_child(ring)
	move_child(ring, 0)


func wants_wisp() -> bool:
	return enabled and end_socket != null and end_socket.wants_wisp()


func accept_wisp(w: Node) -> void:
	# don't stay here — travel through
	w.call("enter_conduit", path, end_socket)
