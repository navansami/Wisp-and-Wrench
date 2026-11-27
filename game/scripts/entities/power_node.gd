class_name PowerNode
extends WispSocket
## Ancient stone pedestal with a crystal orb. Origin = the orb.

const HEIGHT := 120.0


func _ready() -> void:
	super()
	var s := Art.prop("power_node", HEIGHT)
	# orb sits ~22% from the top of the art
	s.position = Vector2(0, HEIGHT * 0.78)
	s.z_index = -1
	add_child(s)
	move_child(s, 0)
