import ComponentController from '../../../node_modules/neo.mjs/src/controller/Component.mjs';

/**
 * @summary Handlers for the board's toolbar: adding a card and choosing the active column filter.
 * @class __APP_NAME__.view.ViewportController
 * @extends Neo.controller.Component
 */
class ViewportController extends ComponentController {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.ViewportController'
         * @protected
         */
        className: '__APP_NAME__.view.ViewportController'
    }

    /**
     * @summary Adds the typed title as a card in the chosen column and clears the input.
     */
    onAddCard() {
        const
            me          = this,
            titleField  = me.getReference('newCardTitle'),
            statusField = me.getReference('newCardStatus'),
            store       = me.getStore('tasks'),
            title       = String(titleField?.value ?? '').trim(),
            status      = statusField?.value || 'backlog',
            activeFilter = me.getState('statusFilter');

        if (!title || !store) {
            titleField?.focus?.();
            return;
        }

        store.addTask({title, status});

        if (activeFilter !== 'all' && activeFilter !== status) {
            me.setState('statusFilter', 'all');
        }

        titleField.value = '';
        titleField.focus?.();
    }

    /**
     * @summary Adds the card when Enter is pressed in the add-card title field.
     * @param {Object} data
     * @param {String} data.key
     */
    onAddTitleKeyDown({key}) {
        if (key === 'Enter') {
            this.onAddCard();
        }
    }

    /** @summary Shows every card. */
    onFilterAll() {
        this.setState('statusFilter', 'all');
    }

    /** @summary Focuses the Backlog column. */
    onFilterBacklog() {
        this.setState('statusFilter', 'backlog');
    }

    /** @summary Focuses the In Progress column. */
    onFilterInProgress() {
        this.setState('statusFilter', 'in-progress');
    }

    /** @summary Focuses the Review column. */
    onFilterReview() {
        this.setState('statusFilter', 'review');
    }

    /** @summary Focuses the Done column. */
    onFilterDone() {
        this.setState('statusFilter', 'done');
    }
}

export default Neo.setupClass(ViewportController);
