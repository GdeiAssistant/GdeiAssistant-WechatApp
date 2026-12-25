// Centred note for empty, failed and finished states. The category only tells assistive
// technology whether this is an error; the words themselves come from the slot.
Component({
  properties: {
    category: {
      type: String,
      value: ''
    }
  }
})
