export default function FormField({
  label,
  name,
  value,
  min = 0,
  max = 100000,
  decimal = false,
}: {
  label: string
  name: string
  value: number | string
  min?: number
  max?: number
  decimal?: boolean
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        required
        min={min}
        max={max}
        step={decimal ? '0.01' : '1'}
        defaultValue={value}
      />
    </label>
  )
}
