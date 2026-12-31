import type { PlayerSpeed } from '../PlayerBar.types'
import { rateLabel } from '../PlayerBar.utils'
import { DropdownButton } from '../../DropdownButton/DropdownButton'
import { Menu } from '../../Menu/Menu'
import { MenuItem } from '../../MenuItem/MenuItem'
import { Popover } from '../../Popover/Popover'
import { usePopover } from '../../Popover/Popover.hooks'

/** Скорость записи: кнопка с нынешней, по нажатию - список. */
export const SpeedButton = <Rate extends number>({
  label,
  value,
  options,
  onPick,
}: PlayerSpeed<Rate>) => {
  const popover = usePopover()

  const handlePick = (rate: Rate) => {
    popover.close()
    onPick(rate)
  }

  return (
    <>
      <DropdownButton
        {...popover.triggerProps}
        size="sm"
        menuLabel={label}
        label={rateLabel(value)}
      />
      <Popover {...popover.popoverProps} width="content" placement="anchorEnd">
        {popover.isOpen && (
          <Menu label={label} autoFocus>
            {options.map((rate) => (
              <MenuItem
                key={rate}
                label={rateLabel(rate)}
                selection="single"
                checked={rate === value}
                // Фокус в списке встаёт на нынешнюю скорость, а не на первую.
                current={rate === value}
                onSelect={() => handlePick(rate)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
