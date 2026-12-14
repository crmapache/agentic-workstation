import type { TimeMenuProps } from '../TimeField.types'
import { Menu } from '../../Menu/Menu'
import { MenuItem } from '../../MenuItem/MenuItem'
import { Popover } from '../../Popover/Popover'
import { usePopover } from '../../Popover/Popover.hooks'
import { SelectField } from '../../SelectField/SelectField'

/**
 * Одна часть времени - узкий SelectField и его список: час, минуты или половина дня. Список -
 * всплывающим слоем (popover), в ряду полей он места не занимает.
 */
export const TimeMenu = ({
  label,
  options,
  checked,
  value,
  optionLabel,
  onSelect,
}: TimeMenuProps) => {
  const popover = usePopover()

  const handleSelect = (option: number) => {
    popover.close()
    onSelect(option)
  }

  return (
    <>
      <SelectField {...popover.triggerProps} label={label} hideLabel value={value} fit />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={label} autoFocus>
            {options.map((option) => (
              <MenuItem
                key={option}
                label={optionLabel(option)}
                selection="single"
                checked={option === checked}
                onSelect={() => handleSelect(option)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
