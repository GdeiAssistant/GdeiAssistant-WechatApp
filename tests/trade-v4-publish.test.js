const test = require('node:test')
const assert = require('node:assert/strict')

const { flush, mountPage, PUBLISH_PAGE } = require('./helpers/trade-harness.js')

test('publish & edit forms: marketplace and lostandfound keep every field, category/mode picker, image upload/preview/remove, validation and edit error recovery', async () => {
  const published = []
  const updated = []
  let centerFailOnce = true

  const apiStub = {
    publish(moduleId, payload) {
      published.push({ moduleId, payload })
      return Promise.resolve({ success: true })
    },
    updateSecondhandItem(id, payload) {
      updated.push({ moduleId: 'marketplace', id, payload })
      return Promise.resolve({ success: true })
    },
    updateLostAndFoundItem(id, payload) {
      updated.push({ moduleId: 'lostandfound', id, payload })
      return Promise.resolve({ success: true })
    },
    getCenter(moduleId) {
      if (centerFailOnce) {
        centerFailOnce = false
        return Promise.resolve({ success: false, message: 'edit load failed' })
      }
      if (moduleId === 'marketplace') {
        return Promise.resolve({
          success: true,
          data: {
            doing: [
              {
                id: 101,
                name: '台灯',
                description: '九成新',
                price: 35,
                location: '北区 5 栋',
                type: 5,
                qq: '123456',
                phone: '13800138000',
                pictureURL: ['/img/lamp.png']
              }
            ],
            sold: [],
            off: []
          }
        })
      }
      return Promise.resolve({
        success: true,
        data: {
          lost: [
            {
              id: 201,
              name: '校园卡',
              description: '蓝色卡套',
              location: '图书馆',
              lostType: 0,
              itemType: 1,
              qq: '123456',
              wechat: 'wx_1',
              phone: '13800138000',
              pictureURL: ['/img/card.png']
            }
          ],
          found: [],
          didfound: []
        }
      })
    }
  }
  const uploadStub = {
    uploadLocalFileByPresignedUrl: () => Promise.resolve('upload/1.jpg'),
    uploadLocalFilesByPresignedUrl: (files) =>
      Promise.resolve(files.map((_, i) => `upload/${i}.jpg`))
  }

  // 1. Lost and found create: mode switch + itemType picker + images + validation + submit
  const { page: lfCreate, calls: lfCalls } = mountPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  lfCreate.onLoad({ module: 'lostandfound' })
  await flush()

  // Validation rejects empty form
  lfCreate.submitPublish()
  assert.equal(published.length, 0)
  assert.ok(lfCalls.topTips.length > 0)

  // Switch lostType to 1 (失物招领) via segmented pills and pick itemType 11 (其他)
  lfCreate.selectLostFoundMode({ currentTarget: { dataset: { index: 1 } } })
  lfCreate.handlePickerChange({
    currentTarget: { dataset: { field: 'lostFoundItemIndex' } },
    detail: { value: 11 }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'name' } },
    detail: { value: '折叠伞' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'location' } },
    detail: { value: '二教 A301' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'wechat' } },
    detail: { value: 'wx_umbrella' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'description' } },
    detail: { value: '黑色折叠伞' }
  })

  // Upload, preview, remove, and re-upload image
  lfCreate.chooseImages()
  assert.equal(lfCreate.data.images.length, 1)
  lfCreate.previewUploadImage({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(lfCalls.previewImage.length, 1)
  lfCreate.removeImage({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(lfCreate.data.images.length, 0)
  lfCreate.chooseImages()
  assert.equal(lfCreate.data.images.length, 1)

  lfCreate.submitPublish()
  await flush()
  assert.equal(published.length, 1)
  assert.equal(published[0].moduleId, 'lostandfound')
  assert.equal(published[0].payload.lostType, 1)
  assert.equal(published[0].payload.itemType, 11)
  assert.deepEqual(published[0].payload.imageKeys, ['upload/0.jpg'])

  // 2. Marketplace edit: initial fetch fails -> retryLoadEdit recovers -> edit saves via updateSecondhandItem
  const { page: mkEdit } = mountPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  mkEdit.onLoad({ module: 'marketplace', mode: 'edit', id: '101' })
  await flush()
  assert.equal(mkEdit.data.loadEditFailed, true)

  await mkEdit.retryLoadEdit()
  assert.equal(mkEdit.data.loadEditFailed, false)
  assert.equal(mkEdit.data.form.name, '台灯')
  assert.equal(mkEdit.data.secondhandTypeIndex, 5)
  assert.equal(mkEdit.data.images.length, 1)

  // Change category to 8 (图书教材) and save
  mkEdit.handlePickerChange({
    currentTarget: { dataset: { field: 'secondhandTypeIndex' } },
    detail: { value: 8 }
  })
  mkEdit.submitPublish()
  await flush()
  assert.equal(updated.length, 1)
  assert.equal(updated[0].moduleId, 'marketplace')
  assert.equal(updated[0].id, '101')
  assert.equal(updated[0].payload.type, 8)
})

test('marketplace create submits every field with mapped category and uploaded images; invalid form blocks the call', async () => {
  const published = []
  const { page, calls } = mountPage(PUBLISH_PAGE, {
    communityApi: {
      publish(moduleId, payload) {
        published.push({ moduleId, payload })
        return Promise.resolve({ success: true })
      }
    },
    uploadService: {
      uploadLocalFilesByPresignedUrl: (files) =>
        Promise.resolve(files.map((_, i) => `upload/${i}.jpg`)),
      uploadLocalFileByPresignedUrl: () => Promise.resolve('upload/0.jpg')
    }
  })
  page.onLoad({ module: 'marketplace' })
  await flush()

  page.submitPublish()
  await flush()
  assert.equal(published.length, 0, 'empty form must not call the API')
  assert.ok(calls.topTips.length > 0)

  const setField = (field, value) =>
    page.setFieldValue({ currentTarget: { dataset: { field } }, detail: { value } })
  setField('name', ' 机械键盘 ')
  setField('price', '88.5')
  setField('location', '南区 3 栋')
  setField('qq', '654321')
  setField('phone', '13900139000')
  setField('description', '青轴，九成新')
  page.chooseImages()
  assert.equal(page.data.images.length, 1)

  // Invalid (bad price) must still block
  setField('price', 'abc')
  const tipsBefore = calls.topTips.length
  page.submitPublish()
  await flush()
  assert.equal(published.length, 0, 'invalid price must not call the API')
  assert.ok(calls.topTips.length > tipsBefore)
  setField('price', '88.5')

  page.handlePickerChange({
    currentTarget: { dataset: { field: 'secondhandTypeIndex' } },
    detail: { value: 8 }
  })
  const expectedType = page.data.secondhandTypeOptions[8].value
  page.submitPublish()
  await flush()

  assert.equal(published.length, 1)
  assert.equal(published[0].moduleId, 'marketplace')
  assert.deepEqual(published[0].payload, {
    name: '机械键盘',
    description: '青轴，九成新',
    price: 88.5,
    location: '南区 3 栋',
    type: expectedType,
    qq: '654321',
    phone: '13900139000',
    imageKeys: ['upload/0.jpg']
  })
})

test('lostandfound edit submits every field with mapped lostType/itemType, keeps images, and validation blocks the call', async () => {
  const updated = []
  const { page, calls } = mountPage(PUBLISH_PAGE, {
    communityApi: {
      updateLostAndFoundItem(id, payload) {
        updated.push({ id, payload })
        return Promise.resolve({ success: true })
      },
      getCenter() {
        return Promise.resolve({
          success: true,
          data: {
            lost: [
              {
                id: 201,
                name: '校园卡',
                description: '蓝色卡套',
                location: '图书馆',
                lostType: 0,
                itemType: 1,
                qq: '123456',
                wechat: 'wx_1',
                phone: '13800138000',
                pictureURL: ['/img/card.png']
              }
            ],
            found: [],
            didfound: []
          }
        })
      }
    },
    uploadService: {
      uploadLocalFilesByPresignedUrl: () => Promise.resolve([]),
      uploadLocalFileByPresignedUrl: () => Promise.resolve('x')
    }
  })
  page.onLoad({ module: 'lostandfound', mode: 'edit', id: '201' })
  await flush()
  assert.equal(page.data.form.name, '校园卡')
  assert.equal(page.data.images.length, 1)

  const setField = (field, value) =>
    page.setFieldValue({ currentTarget: { dataset: { field } }, detail: { value } })

  // Blank required field blocks the update
  setField('name', '   ')
  const tipsBefore = calls.topTips.length
  page.submitPublish()
  await flush()
  assert.equal(updated.length, 0, 'invalid edit must not call the API')
  assert.ok(calls.topTips.length > tipsBefore)

  setField('name', ' 校园卡（新） ')
  setField('description', '蓝色卡套，已补办')
  setField('location', '二教 B201')
  setField('qq', '777888')
  setField('wechat', 'wx_new')
  setField('phone', '13700137000')
  page.selectLostFoundMode({ currentTarget: { dataset: { index: 1 } } })
  page.handlePickerChange({
    currentTarget: { dataset: { field: 'lostFoundItemIndex' } },
    detail: { value: 7 }
  })
  const expectedLostType = page.data.lostFoundModeOptions[1].value
  const expectedItemType = page.data.lostFoundItemOptions[7].value
  page.submitPublish()
  await flush()

  assert.equal(updated.length, 1)
  assert.equal(updated[0].id, '201')
  assert.deepEqual(updated[0].payload, {
    name: '校园卡（新）',
    description: '蓝色卡套，已补办',
    location: '二教 B201',
    lostType: expectedLostType,
    itemType: expectedItemType,
    qq: '777888',
    wechat: 'wx_new',
    phone: '13700137000'
  })
  assert.equal(page.data.images.length, 1, 'existing image is preserved on edit')
})
