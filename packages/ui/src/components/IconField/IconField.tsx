import { IconPlaque } from '../IconPlaque/IconPlaque'
import { Popover } from '../Popover/Popover'
import { usePopover } from '../Popover/Popover.hooks'
import { SelectField } from '../SelectField/SelectField'
import type { IconFieldProps } from './IconField.types'
import { IconGrid } from './parts/IconGrid'

/**
 * Выбор значка в форме: SelectField со значком и именем выбранного, по нажатию - панель с поиском
 * и сеткой значков группами. Первой строкой - «подобрать самому» со значком, который тогда встанет.
 * Значение, которого в наборе нет (выбрано в версии новее), стоит в поле как есть: открыть форму не
 * должно молча менять выбранное. Выбор словами из короткого списка - ChoiceField.
 */
export const IconField = ({ label, value, auto, groups, onPick, ...texts }: IconFieldProps) => {
  const popover = usePopover()
  const chosen =
    value === null
      ? auto
      : groups.flatMap(({ options }) => options).find((option) => option.value === value)

  const handlePick = (picked: string | null) => {
    popover.close()
    onPick(picked)
  }

  return (
    <>
      <SelectField
        {...popover.triggerProps}
        label={label}
        value={chosen?.label ?? value}
        leading={chosen && <IconPlaque bare icon={chosen.icon} tone={chosen.tone} />}
      />
      <Popover {...popover.popoverProps} width="lg">
        {popover.isOpen && (
          <IconGrid
            {...texts}
            label={label}
            value={value}
            auto={auto}
            groups={groups}
            onPick={handlePick}
          />
        )}
      </Popover>
    </>
  )
}
