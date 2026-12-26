import Button       from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import Component    from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import BaseViewport from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import StateProvider from '../../../node_modules/neo.mjs/src/state/Provider.mjs';
import profile      from '../profile.mjs';

const scales = ['Small', 'Medium', 'Large'];
const projects = profile.projects.map(({title, description, url}) => ({
    tag: 'article', cls: ['portfolio-project'], cn: [
        {tag: 'h3', text: title},
        {tag: 'p', text: description},
        ...(/^https?:\/\//i.test(url || '') ? [{tag: 'a', href: url, text: 'Open project ↗'}] : [])
    ]
}));

/**
 * @summary A personal portfolio with an editable project list and an interactive type specimen.
 * @class __APP_NAME__.view.Viewport
 * @extends Neo.container.Viewport
 */
class Viewport extends BaseViewport {
    static config = {
        /**
         * @member {String} className='__APP_NAME__.view.Viewport'
         * @protected
         */
        className: '__APP_NAME__.view.Viewport',
        /**
         * @member {String[]} cls=['portfolio-viewport']
         * @reactive
         */
        cls: ['portfolio-viewport'],
        /**
         * @member {Object|null} layout=null
         * @reactive
         */
        layout: null,
        /**
         * @member {Object} stateProvider
         * @reactive
         */
        stateProvider: {module: StateProvider, data: {scale: 1}},
        /**
         * @member {Object[]} items
         * @reactive
         */
        items: [{
            module: Component, tag: 'header', cls: ['portfolio-header'],
            vdom: {cn: [
                {tag: 'span', cls: ['portfolio-wordmark'], text: profile.name},
                {tag: 'span', text: 'Personal portfolio'}
            ]}
        }, {
            ntype: 'container', tag: 'main', layout: null, cls: ['portfolio-main'], items: [{
                ntype: 'container', layout: null, cls: ['portfolio-hero'], items: [{
                    module: Component, cls: ['portfolio-intro'], vdom: {cn: [
                        {tag: 'p', cls: ['portfolio-role'], text: profile.role},
                        {tag: 'h1', text: profile.name},
                        {tag: 'p', cls: ['portfolio-lede'], text: profile.introduction}
                    ]}
                }, {
                    ntype: 'container', tag: 'section', layout: null, cls: ['portfolio-specimen'], items: [{
                        module: Component, tag: 'h2', cls: ['portfolio-specimen-title'], text: 'Type specimen'
                    }, {
                        module: Component, tag: 'p', text: 'Aa',
                        bind: {cls: data => ['portfolio-specimen-type', 'portfolio-scale-' + data.scale]}
                    }, {
                        ntype: 'container', layout: null, cls: ['portfolio-controls'], items: [
                            {module: Button, text: 'Change type size', handler: 'up.onChangeScale'},
                            {module: Component, tag: 'span', role: 'status', cls: ['portfolio-scale-caption'],
                                bind: {text: data => scales[data.scale] + ' scale'}}
                        ]
                    }]
                }]
            }, {
                module: Component, tag: 'section', cls: ['portfolio-work'], vdom: {cn: [
                    {tag: 'h2', text: 'Selected work'},
                    {cls: ['portfolio-projects'], cn: projects.length ? projects : [
                        {tag: 'p', cls: ['portfolio-empty'], text: 'Add your first project in profile.mjs.'}
                    ]}
                ]}
            }, {
                module: Component, tag: 'section', cls: ['portfolio-about'], vdom: {cn: [
                    {tag: 'h2', text: 'About'},
                    {cn: [
                        {tag: 'p', text: profile.about},
                        ...(profile.email ? [{tag: 'a', href: 'mailto:' + profile.email, text: 'Get in touch ↗'}] : [])
                    ]}
                ]}
            }]
        }, {
            module: Component, tag: 'footer', cls: ['portfolio-footer'],
            vdom: {cn: [{tag: 'span', text: profile.name}, {tag: 'a', href: 'https://neomjs.com/', text: 'Built with Neo.mjs'}]}
        }]
    }

    /** @summary Cycles the size and accessible caption of the type specimen. */
    onChangeScale() {
        const state = this.getStateProvider();
        state.setData('scale', (state.getData('scale') + 1) % scales.length)
    }
}

export default Neo.setupClass(Viewport);
