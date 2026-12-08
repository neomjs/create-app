import Button       from '../../../node_modules/neo.mjs/src/button/Base.mjs';
import BaseViewport from '../../../node_modules/neo.mjs/src/container/Viewport.mjs';
import profile      from '../profile.mjs';

// Only allow explicitly supported link schemes in editable profile data.
const projectLink = url => typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
const projects = Array.isArray(profile.projects) ? profile.projects : [];
const projectItems = projects.map(project => {
    let url = projectLink(project.url);
    return {
        ntype: 'container', cls: ['portfolio-project'], items: [
            {ntype: 'container', cls: ['portfolio-project-copy'], items: [
                {ntype: 'component', tag: 'h3', text: String(project.title || 'Untitled project')},
                {ntype: 'component', tag: 'p', text: String(project.description || '')},
                ...(url ? [{ntype: 'component', tag: 'a', text: 'View project ↗', vdom: {href: url}}] : [])
            ]}
        ]
    }
});

/**
 * @summary An editable editorial portfolio with a small interactive type study.
 * @class __APP_NAME__.view.Viewport
 * @extends Neo.container.Viewport
 */
class Viewport extends BaseViewport {
    static config = {
        className    : '__APP_NAME__.view.Viewport',
        cls          : ['portfolio-viewport'],
        stateProvider: {data: {scale: 1}},
        items: [{
            ntype: 'container', cls: ['portfolio-page'], items: [{
                ntype: 'container', tag: 'header', cls: ['portfolio-header'], items: [
                    {ntype: 'component', tag: 'span', cls: ['portfolio-brand'], text: String(profile.name)},
                    {ntype: 'component', tag: 'span', cls: ['portfolio-header-note'], text: 'Portfolio'}
                ]
            }, {
                ntype: 'container', tag: 'main', items: [{
                    ntype: 'container', cls: ['portfolio-hero'], items: [
                        {ntype: 'component', tag: 'h1', cls: ['portfolio-title'], text: String(profile.role)},
                        {ntype: 'container', cls: ['portfolio-hero-bottom'], items: [
                            {ntype: 'component', tag: 'p', cls: ['portfolio-intro'], text: String(profile.introduction)},
                            {ntype: 'component', tag: 'span', cls: ['portfolio-mark'], vdom: {'aria-hidden': 'true', text: '✳'}}
                        ]}
                    ]
                }, {
                    ntype: 'container', tag: 'section', cls: ['portfolio-section', 'portfolio-about'], items: [
                        {ntype: 'component', tag: 'p', cls: ['portfolio-section-label'], text: 'Profile'},
                        {ntype: 'container', cls: ['portfolio-section-content'], items: [
                            {ntype: 'component', tag: 'h2', text: 'A little about me'},
                            {ntype: 'component', tag: 'p', cls: ['portfolio-body'], text: String(profile.about)},
                            ...(typeof profile.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) ? [
                                {ntype: 'component', tag: 'a', cls: ['portfolio-link'], text: 'Get in touch ↗', vdom: {href: `mailto:${profile.email}`}}
                            ] : [])
                        ]}
                    ]
                }, {
                    ntype: 'container', tag: 'section', cls: ['portfolio-section', 'portfolio-work'], items: [
                        {ntype: 'component', tag: 'p', cls: ['portfolio-section-label'], text: 'Projects'},
                        {ntype: 'container', cls: ['portfolio-section-content'], items: [
                            {ntype: 'component', tag: 'h2', text: 'Selected work'},
                            ...(projectItems.length ? projectItems : [{ntype: 'component', tag: 'p', cls: ['portfolio-empty'], text: 'Your projects will find a home here. Add the first one in profile.mjs.'}])
                        ]}
                    ]
                }, {
                    ntype: 'container', tag: 'section', cls: ['portfolio-section', 'portfolio-study'], items: [
                        {ntype: 'component', tag: 'p', cls: ['portfolio-section-label'], text: 'Starter piece'},
                        {ntype: 'container', cls: ['portfolio-section-content'], items: [
                            {ntype: 'component', tag: 'h2', text: 'A study in scale'},
                            {ntype: 'component', tag: 'p', cls: ['portfolio-body'], text: 'A small interactive type specimen to explore, edit, or replace with something of your own.'},
                            {ntype: 'container', cls: ['portfolio-specimen'], items: [
                                {ntype: 'component', tag: 'p', cls: ['portfolio-specimen-type'], bind: {cls: data => ['portfolio-specimen-type', `portfolio-scale-${data.scale}`]}, text: 'Make space\nfor ideas.'},
                                {module: Button, cls: ['portfolio-scale-button'], text: 'Change type size', handler: 'up.onChangeScale'},
                                {ntype: 'component', tag: 'p', cls: ['portfolio-scale-caption'], bind: {text: data => ['Small', 'Medium', 'Large'][data.scale] + ' scale'}, text: 'Medium scale'}
                            ]}
                        ]}
                    ]
                }]
            }, {
                ntype: 'container', tag: 'footer', cls: ['portfolio-footer'], items: [
                    {ntype: 'component', tag: 'span', text: String(profile.name)},
                    {ntype: 'component', tag: 'a', vdom: {href: 'https://neomjs.com/'}, text: 'Built with Neo.mjs'}
                ]
            }]
        }]
    }

    /** @summary Changes the type specimen and its caption together. */
    onChangeScale() {
        const state = this.getStateProvider();
        state.setData({scale: (state.getData('scale') + 1) % 3})
    }
}

export default Neo.setupClass(Viewport);
