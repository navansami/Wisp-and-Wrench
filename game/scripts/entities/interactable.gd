class_name Interactable
extends Node2D
## Something Wrench can use with the interact button.

signal used

@export var interact_radius := 120.0
@export var hold_time := 0.0          # > 0 means "hold to use" (repairs, cranks)
@export var prompt_height := 170.0
var enabled := true


func _ready() -> void:
	add_to_group("interactable")


func can_interact(_w: Node) -> bool:
	return enabled


func interact(_w: Node) -> void:
	used.emit()
